/**
 * Resident dispatch.
 *
 * One dispatch = one working session started through the host subagent seam
 * with `delivery: 'caller'`. The caller keeps the activation promise, so a
 * successful worker never writes a settlement notice into the resident turn;
 * only failures and timeouts wake the resident (D0018).
 */

import { RESIDENT_DEFAULTS } from './config.js'

const WORKER_PRESETS = Object.freeze(['hnflow', 'standard'])

/**
 * Build a coded error.
 * @param {string} code - stable code.
 * @param {string} message - readable message.
 * @returns {Error} error.
 */
function failure(code, message) {
  return Object.assign(new Error(message), { code })
}

/**
 * Final assistant text from a subagent result.
 * @param {unknown} output - content blocks.
 * @returns {string} joined text.
 */
function outputText(output) {
  if (!Array.isArray(output)) return ''
  return output
    .filter((block) => block !== null && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('\n')
    .trim()
}

/**
 * Keep the final report bounded before it reaches the card.
 * @param {string} text - report text.
 * @returns {string} at most `reportMaxLines` lines.
 */
function reportText(text) {
  return text.split('\n').slice(0, RESIDENT_DEFAULTS.reportMaxLines).join('\n').trim()
}

/**
 * The working brief a spawned session receives.
 * @param {Record<string, any>} task - resident task.
 * @returns {string} prompt text.
 */
function briefPrompt(task) {
  return [
    `You are the working session for resident task ${task.id}: ${task.title}.`,
    task.brief,
    '',
    'Work in this project. Do not wait for the resident agent and do not ask it questions.',
    'Finish with a report of at most five lines: what changed, how it was verified, and any blocker.',
  ].join('\n')
}

/**
 * Create the resident dispatcher.
 * @param {{
 *   subagents?: (() => Record<string, any> | undefined) | Record<string, any>,
 *   store: Record<string, any>,
 *   wake?: Function,
 *   logger?: Record<string, any>,
 *   maxParallel?: number,
 *   timeoutMs?: number,
 * }} options - wiring.
 * @returns {Record<string, any>} dispatcher.
 */
export function createResidentDispatch(options) {
  const store = options.store
  const wake = options.wake
  const logger = options.logger ?? {}
  const maxParallel = Number.isInteger(options.maxParallel) ? options.maxParallel : RESIDENT_DEFAULTS.maxParallel
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : RESIDENT_DEFAULTS.dispatchTimeoutMs
  const subagents = () => (typeof options.subagents === 'function' ? options.subagents() : options.subagents)
  /** @type {Map<string, Record<string, any>>} */
  const active = new Map()
  /** @type {Promise<unknown>} */
  let queue = Promise.resolve()

  /**
   * Run dispatch/cancel operations one at a time so two dispatches cannot both
   * read the same free slot.
   * @template T
   * @param {() => Promise<T>} operation - work.
   * @returns {Promise<T>} result.
   */
  function serial(operation) {
    const run = queue.then(operation, operation)
    queue = run.catch(() => {})
    return run
  }

  /**
   * Settle one activation exactly once.
   * @param {string} id - task id.
   * @param {{kind: 'success' | 'failure' | 'timeout', report: string}} outcome - result.
   * @returns {Promise<void>} resolves once persisted.
   */
  function settle(id, outcome) {
    return serial(async () => {
      const slot = active.get(id)
      if (slot === undefined) return
      active.delete(id)
      if (slot.timer !== undefined) clearTimeout(slot.timer)
      try {
        const task = await store.getTask(id)
        if (task === null || task.status === 'cancelled') return
        const report = reportText(outcome.report)
        const at = new Date().toISOString()
        if (outcome.kind === 'success') {
          const finalized = await store.finalizeTask(id, {
            status: 'done',
            report,
            unread: false,
            telemetry: {
              chat: { lastAssistant: report || 'worker finished', lastEventType: 'done', updatedAt: at },
              progress: { phase: 'idle', running: false, lastEventAt: at },
              worker: { running: false },
            },
          })
          if (finalized.status !== 'done') return
          await store.appendEvent(id, { kind: 'done', text: 'worker finished', unread: false })
          return
        }
        const status = outcome.kind === 'timeout' ? 'blocked' : 'failed'
        const finalized = await store.finalizeTask(id, {
          status,
          report,
          unread: true,
          telemetry: {
            chat: { lastAssistant: report || `worker ${status}`, lastEventType: status, updatedAt: at },
            progress: { phase: 'idle', running: false, lastEventAt: at },
            worker: { running: false },
          },
        })
        if (finalized.status !== status) return
        await store.appendEvent(id, { kind: status, text: report, unread: true })
        if (typeof wake === 'function') {
          const latest = await store.getTask(id)
          try {
            await wake({
              task: latest ?? task,
              text: `任务 ${id} ${status}：${report}`,
              sessionId: latest?.residentSessionId ?? task.residentSessionId ?? undefined,
            })
          } catch (error) {
            logger.warn?.('resident: cannot wake after %s: %o', status, error)
          }
        }
      } catch (error) {
        logger.warn?.('resident: cannot settle task %s: %o', id, error)
      }
    })
  }

  return {
    /**
     * Mark workers left `running` by a previous process as interrupted.
     * @returns {Promise<number>} recovered task count.
     */
    async recover() {
      const tasks = await store.listTasks()
      let count = 0
      for (const task of tasks) {
        if (task.status !== 'running') continue
        await store.updateTask(task.id, { status: 'blocked', unread: true })
        await store.appendEvent(task.id, { kind: 'interrupted', text: 'worker lost on restart', unread: true })
        count += 1
      }
      return count
    },

    /**
     * Dispatch one queued task to a working session.
     * @param {string} id - task id.
     * @param {{parent?: unknown, sessionId?: string, cwd?: string}} input - resident context.
     * @returns {Promise<Record<string, any>>} running task.
     */
    dispatch(id, input = {}) {
      return serial(async () => {
        const task = await store.getTask(id)
        if (task === null) throw failure('task-missing', `no resident task ${id}`)
        if (!['queued', 'blocked'].includes(task.status)) throw failure('task-not-dispatchable', `task ${id} is ${task.status}`)
        if (typeof task.brief !== 'string' || task.brief.trim().length === 0) throw failure('brief-missing', `task ${id} has no brief`)
        if (!WORKER_PRESETS.includes(task.preset)) throw failure('preset-invalid', `resident workers use ${WORKER_PRESETS.join('/')}`)
        const cwd = String(task.cwd || input.cwd || '').trim()
        if (cwd.length === 0) throw failure('cwd-missing', `task ${id} has no working directory`)
        if (input.parent === undefined) throw failure('parent-missing', 'dispatch needs the resident agent as parent')
        const service = subagents()
        if (typeof service?.startActivation !== 'function') {
          throw failure('subagents-unavailable', 'the host has no subagent service; the task stays queued')
        }
        const running = (await store.listTasks()).filter((entry) => entry.status === 'running').length
        if (running >= maxParallel) throw failure('too-many-running', `resident runs at most ${maxParallel} workers`)

        const controller = new AbortController()
        let activation
        try {
          activation = await service.startActivation({
            provider: 'spawn',
            label: `resident ${id}`,
            delivery: 'caller',
            signal: controller.signal,
            parent: input.parent,
            cwd,
            agentPreset: task.preset,
            maxDepth: 1,
            prompt: [{ type: 'text', text: briefPrompt(task) }],
          })
        } catch (error) {
          throw failure('dispatch-failed', `cannot start worker for ${id}: ${error?.message ?? String(error)}`)
        }
        const workerSessionId = String(activation.childId ?? '')
        let updated
        try {
          updated = await store.updateTask(id, {
            status: 'running',
            worker: { sessionId: workerSessionId, dispatchedAt: new Date().toISOString() },
            residentSessionId: input.sessionId ?? null,
            pendingApproval: false,
          })
          await store.appendEvent(id, { kind: 'dispatch', text: `worker ${workerSessionId} started`, unread: false })
        } catch (error) {
          try {
            await activation.dispose?.()
          } catch (cleanupError) {
            logger.warn?.('resident: cannot dispose %s after a ledger failure: %o', id, cleanupError)
          }
          try {
            await store.updateTask(id, { status: 'failed', report: 'cannot record the dispatch', unread: true })
          } catch (ledgerError) {
            logger.warn?.('resident: cannot mark %s failed: %o', id, ledgerError)
          }
          throw failure('dispatch-failed', `cannot record worker ${workerSessionId}: ${error?.message ?? String(error)}`)
        }
        const timer = timeoutMs > 0
          ? setTimeout(() => {
            void settle(id, { kind: 'timeout', report: `worker ${workerSessionId} timed out after ${Math.round(timeoutMs / 1000)}s` })
            void Promise.resolve().then(() => activation.dispose?.()).catch(() => {})
          }, timeoutMs)
          : undefined
        timer?.unref?.()
        active.set(id, { activation, timer, controller })
        Promise.resolve(activation.result)
          .then((result) => settle(id, {
            kind: result?.stopReason === 'completed' ? 'success' : 'failure',
            report: outputText(result?.output) || `worker ended with ${String(result?.stopReason ?? 'error')}`,
          }))
          .catch((error) => settle(id, {
            kind: 'failure',
            report: `worker failed: ${error?.message ?? String(error)}`,
          }))
        return updated
      })
    },

    /**
     * Cancel a running worker and free its slot.
     * @param {string} id - task id.
     * @returns {Promise<Record<string, any>>} cancelled task.
     */
    cancel(id) {
      return serial(async () => {
        const task = await store.getTask(id)
        if (task === null) throw failure('task-missing', `no resident task ${id}`)
        if (['done', 'failed', 'cancelled'].includes(task.status)) {
          throw failure('task-not-cancellable', `task ${id} is already ${task.status}`)
        }
        const slot = active.get(id)
        if (slot !== undefined) {
          active.delete(id)
          if (slot.timer !== undefined) clearTimeout(slot.timer)
          try {
            await slot.activation?.dispose?.()
          } catch (error) {
            logger.warn?.('resident: cannot dispose %s: %o', id, error)
          }
        }
        const updated = await store.updateTask(id, { status: 'cancelled', pendingApproval: false })
        await store.appendEvent(id, { kind: 'cancelled', text: 'cancelled by the resident', unread: false })
        return updated
      })
    },

    /**
     * Dispose every live activation.
     * @returns {Promise<void>} resolves always.
     */
    async close() {
      for (const [id, slot] of active) {
        if (slot.timer !== undefined) clearTimeout(slot.timer)
        try {
          await slot.activation?.dispose?.()
        } catch (error) {
          logger.warn?.('resident: cannot dispose %s on close: %o', id, error)
        }
      }
      active.clear()
    },

    /**
     * Number of workers this process is currently tracking.
     * @returns {number} live activations.
     */
    live() {
      return active.size
    },
  }
}

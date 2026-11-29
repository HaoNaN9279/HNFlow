/**
 * Resident dispatch.
 *
 * A worker is an ordinary Agent session rooted at the workspace that owns the
 * task's `cwd`. The session is attached to that workspace, so it appears in the
 * sidebar and the user can answer approvals there. Dispatch sends the brief,
 * watches the brief turn through `session/event`, and settles the ledger
 * itself. The resident agent never waits on the worker.
 */

import { randomUUID } from 'node:crypto'
import { accessSync, constants, realpathSync, statSync } from 'node:fs'
import path from 'node:path'
import { RESIDENT_DEFAULTS } from './config.js'
import { messageText } from './observer.js'
import { TASK_AGENTS } from './store.js'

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
 * Detect the Windows workspace grant failure the host reports for an
 * unwritable directory.
 * @param {unknown} error - thrown error.
 * @returns {boolean} whether this is an ACL grant failure.
 */
function isAclFailure(error) {
  const message = String(error?.message ?? error)
  return /windows-acl|SetNamedSecurityInfoW|Win32Error|Win32 5/u.test(message)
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
 * The working brief a worker session receives.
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
 * Canonicalise a directory for workspace matching.
 * @param {string} value - path.
 * @returns {string} canonical path.
 */
function canonicalPath(value) {
  const absolute = path.resolve(value)
  let resolved = absolute
  try {
    resolved = realpathSync.native(absolute)
  } catch {
    // A missing path still has to compare, so keep the absolute form.
  }
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

/**
 * Validate a working directory: existing directory, writable by this process.
 * @param {string} value - path.
 * @returns {string} absolute path.
 */
function workingDirectory(value) {
  const absolute = path.resolve(value)
  let stats
  try {
    stats = statSync(absolute)
  } catch {
    throw failure('cwd-invalid', `working directory ${value} does not exist`)
  }
  if (!stats.isDirectory()) throw failure('cwd-invalid', `working directory ${value} is not a directory`)
  try {
    accessSync(absolute, constants.W_OK)
  } catch {
    throw failure('cwd-invalid', `working directory ${value} is not writable`)
  }
  return absolute
}

/**
 * Read the worker session id from either ledger shape.
 * @param {Record<string, any>} task - resident task.
 * @returns {string} session id or empty.
 */
function workerSessionId(task) {
  const worker = task?.worker
  if (typeof worker === 'string') return worker
  return typeof worker?.sessionId === 'string' ? worker.sessionId : ''
}

/**
 * Read the brief boundary from the ledger.
 * @param {Record<string, any>} task - resident task.
 * @returns {number} event seq, or -1.
 */
function briefSeq(task) {
  const value = task?.worker?.briefSeq
  return Number.isInteger(value) && value >= 0 ? value : -1
}

/**
 * Map one worker turn ending to the ledger outcome.
 * @param {Record<string, any>} reason - `turn/end` reason.
 * @param {string} text - the brief turn's last assistant text.
 * @returns {{status: string, report: string, cancel?: 'parent'}} outcome.
 */
function turnOutcome(reason, text) {
  const kind = reason?.kind
  if (kind === 'completed' || kind === 'max-tokens') {
    return { status: 'done', report: text || 'worker finished' }
  }
  if (kind === 'aborted') {
    const cause = reason?.reason?.kind
    if (cause === 'user') return { status: 'cancelled', report: 'worker cancelled' }
    return { status: 'blocked', report: 'worker cancelled' }
  }
  if (kind === 'error') {
    const message = reason?.error?.message ?? 'worker failed'
    return { status: 'failed', report: String(message) }
  }
  return { status: 'failed', report: `worker stopped: ${String(kind ?? 'unknown')}` }
}

/**
 * Create the resident dispatcher.
 * @param {{
 *   agents?: (() => Record<string, any> | undefined) | Record<string, any>,
 *   agentPresets?: (() => Record<string, any> | undefined) | Record<string, any>,
 *   agentDefaultModel?: (() => Record<string, any> | undefined) | Record<string, any>,
 *   workspaceRegistry?: (() => Record<string, any> | undefined) | Record<string, any>,
 *   loadUserMessage?: (() => Promise<Function> | Function),
 *   subscribe?: (handler: (session: any, event: any) => void) => (() => void) | void,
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
  const agents = () => (typeof options.agents === 'function' ? options.agents() : options.agents)
  const agentPresets = () => (typeof options.agentPresets === 'function' ? options.agentPresets() : options.agentPresets)
  const agentDefaultModel = () => (typeof options.agentDefaultModel === 'function' ? options.agentDefaultModel() : options.agentDefaultModel)
  const workspaceRegistry = () => (typeof options.workspaceRegistry === 'function' ? options.workspaceRegistry() : options.workspaceRegistry)
  const settings = () => (typeof options.settings === 'function' ? options.settings() : options.settings)
  const sessionTitle = () => (typeof options.sessionTitle === 'function' ? options.sessionTitle() : options.sessionTitle)
  const selectInitialAgent = typeof options.selectInitialAgent === 'function' ? options.selectInitialAgent : null
  /** @type {Map<string, Record<string, any>>} */
  const active = new Map()
  /** @type {Promise<unknown>} */
  let queue = Promise.resolve()
  /** @type {(() => void) | null} */
  let unsubscribe = null
  let subscribed = false

  /**
   * Run dispatch/cancel creation and state transitions one at a time.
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
   * Subscribe once to host session events.
   * @returns {void}
   */
  function ensureSubscribed() {
    if (subscribed) return
    subscribed = true
    if (typeof options.subscribe !== 'function') return
    const dispose = options.subscribe(handleEvent)
    unsubscribe = typeof dispose === 'function' ? dispose : null
  }

  /**
   * Resolve the task cwd under its scope. System tasks belong to the configured
   * workspace; project tasks must name an existing directory.
   * @param {Record<string, any>} task - resident task.
   * @param {string} requested - dispatch input cwd.
   * @returns {string} absolute cwd.
   */
  function taskCwd(task, requested) {
    const scope = task.scope === 'project' ? 'project' : 'system'
    if (scope === 'project') {
      const explicit = String(task.cwd || '').trim()
      if (explicit.length === 0) throw failure('cwd-missing', `project task ${task.id} needs a cwd`)
      return workingDirectory(explicit)
    }
    const explicit = String(task.cwd || requested || '').trim()
    const current = settings()?.current?.()
    const system = current?.workspaceDirEffective
    if (typeof system !== 'string' || system.length === 0) {
      throw failure('workspace-dir-invalid', 'the resident workspace directory is not configured')
    }
    const root = workingDirectory(system)
    if (explicit.length === 0) return root
    const chosen = workingDirectory(explicit)
    if (canonicalPath(chosen) !== canonicalPath(root)) {
      throw failure('cwd-not-system', `system task ${task.id} must stay in ${system}`)
    }
    return chosen
  }

  /**
   * Build the sidebar title for a worker.
   * @param {Record<string, any>} task - resident task.
   * @returns {string} bounded title.
   */
  function workerTitle(task) {
    const title = String(task.title ?? '').replace(/\s+/gu, ' ').trim().slice(0, 60)
    return `${task.id} · ${title.length > 0 ? title : 'Zeus worker'}`
  }

  /**
   * Find or create the workspace that owns a directory.
   * @param {string} cwd - working directory.
   * @returns {Promise<Record<string, any>>} workspace.
   */
  async function workspaceFor(cwd) {
    const registry = workspaceRegistry()
    if (typeof registry?.list !== 'function' || typeof registry?.create !== 'function') {
      throw failure('workspace-unavailable', 'the host has no workspace registry; the task stays queued')
    }
    const wanted = canonicalPath(cwd)
    let workspaces
    try {
      workspaces = await registry.list()
    } catch (error) {
      throw failure('workspace-unavailable', `cannot list workspaces: ${error?.message ?? String(error)}`)
    }
    const found = Array.isArray(workspaces)
      ? workspaces.find((workspace) => typeof workspace?.path === 'string' && canonicalPath(workspace.path) === wanted)
      : undefined
    if (found !== undefined) return found
    try {
      return await registry.create(cwd)
    } catch (error) {
      const code = isAclFailure(error) ? 'workspace-acl' : 'workspace-create-failed'
      throw failure(code, `cannot create a workspace for ${cwd}: ${error?.message ?? String(error)}`)
    }
  }

  /**
   * Read the host default model selection.
   * @returns {{provider: string, model: string, reasoningEffort?: string}} selection.
   */
  function defaultSelection() {
    const defaults = agentDefaultModel()
    let selection
    try {
      selection = defaults?.currentSelection?.()
    } catch (error) {
      throw failure('model-unavailable', 'the host cannot read its default model')
    }
    if (typeof selection?.provider !== 'string' || selection.provider.length === 0
      || typeof selection?.model !== 'string' || selection.model.length === 0) {
      throw failure('model-unavailable', 'the host has no default model for a worker')
    }
    return selection
  }

  /**
   * Create and attach one ordinary worker session.
   * @param {{cwd: string, preset: string}} input - creation input.
   * @returns {Promise<{agent: Record<string, any>, workspace: Record<string, any>}>} created pair.
   */
  async function createWorker(input) {
    const registry = agents()
    if (typeof registry?.create !== 'function') {
      throw failure('agents-unavailable', 'the host cannot create a worker session; the task stays queued')
    }
    const presets = agentPresets()
    if (typeof presets?.mount !== 'function') {
      throw failure('preset-unavailable', 'the host cannot mount a worker preset')
    }
    defaultSelection()
    const workspace = await workspaceFor(input.cwd)
    let handle
    try {
      handle = await registry.create({
        sessionId: `session-${randomUUID()}`,
        agentOptions: {
          get provider() { return defaultSelection().provider },
          get model() { return defaultSelection().model },
          get reasoningEffort() { return defaultSelection().reasoningEffort },
        },
        meta: { cwd: workspace.path, agentPreset: input.preset },
        setup: async (agentCtx) => { await presets.mount(agentCtx, input.preset) },
      })
    } catch (error) {
      if (String(error?.code ?? '') === 'agent-preset/not-found') {
        throw failure('preset-unavailable', `the host cannot mount ${input.preset}`)
      }
      const code = isAclFailure(error) ? 'workspace-acl' : 'session-create-failed'
      throw failure(code, `cannot create a worker: ${error?.message ?? String(error)}`)
    }
    const agent = handle?.agent
    if (agent === undefined || typeof agent.id !== 'string' || agent.id.length === 0) {
      throw failure('session-create-failed', 'the host returned no worker session id')
    }
    const dispose = async () => {
      try {
        await handle?.dispose?.()
      } catch (error) {
        logger.warn?.('resident: cannot dispose unattached worker %s: %o', agent.id, error)
      }
    }
    if (typeof workspace.attachSession !== 'function') {
      await dispose()
      throw failure('workspace-attach-failed', 'the workspace cannot attach sessions')
    }
    try {
      await workspace.attachSession(agent.id)
    } catch (error) {
      await dispose()
      const code = isAclFailure(error) ? 'workspace-acl' : 'workspace-attach-failed'
      throw failure(code, `cannot attach worker ${agent.id}: ${error?.message ?? String(error)}`)
    }
    return { agent, workspace, dispose }
  }

  /**
   * Stop the timeout while a worker waits for an approval.
   * @param {Record<string, any>} slot - active slot.
   * @returns {void}
   */
  function pauseTimer(slot) {
    if (slot.timer === undefined) return
    clearTimeout(slot.timer)
    slot.timer = undefined
    slot.remainingMs = Math.max(1, slot.deadline - Date.now())
  }

  /**
   * Resume the timeout after the last approval is decided.
   * @param {Record<string, any>} slot - active slot.
   * @returns {void}
   */
  function resumeTimer(slot) {
    if (slot.timer !== undefined || slot.settled) return
    slot.deadline = Date.now() + slot.remainingMs
    slot.timer = setTimeout(() => {
      slot.timer = undefined
      void finish(slot.id, { status: 'blocked', report: 'worker timed out', cancel: 'parent' })
    }, slot.remainingMs)
    slot.timer?.unref?.()
  }

  /**
   * Persist an approval state and pause or resume the timeout.
   * @param {Record<string, any>} slot - active slot.
   * @param {boolean} pending - approval state.
   * @returns {Promise<void>} resolves after the ledger write.
   */
  async function setPending(slot, pending) {
    try {
      await store.updateTask(slot.id, {
        pendingApproval: pending,
        progress: {
          phase: pending ? 'waiting-approval' : 'running',
          running: !slot.settled,
          lastEventAt: new Date().toISOString(),
        },
      })
    } catch (error) {
      logger.warn?.('resident: cannot update approval for %s: %o', slot.id, error)
    }
  }

  /**
   * Settle one worker exactly once. Never enters `serial()`.
   * @param {string} id - task id.
   * @param {{status: string, report: string, cancel?: 'parent' | 'user'}} outcome - result.
   * @returns {Promise<void>} resolves once persisted.
   */
  async function finish(id, outcome) {
    const slot = active.get(id)
    if (slot === undefined || slot.settled) return
    slot.settled = true
    if (slot.timer !== undefined) clearTimeout(slot.timer)
    active.delete(id)
    if (outcome.cancel !== undefined) {
      try {
        slot.agent?.cancel?.({ kind: outcome.cancel })
      } catch (error) {
        logger.warn?.('resident: cannot cancel worker %s: %o', slot.sessionId, error)
      }
    }
    const report = reportText(outcome.report ?? '')
    const at = new Date().toISOString()
    const unread = outcome.status !== 'cancelled'
    try {
      const finalized = await store.finalizeTask(id, {
        expectedStatus: 'running',
        status: outcome.status,
        report,
        unread,
        pendingApproval: false,
        telemetry: {
          chat: {
            lastAssistant: report || (outcome.status === 'done' ? 'worker finished' : outcome.status),
            lastEventType: outcome.status,
            updatedAt: at,
          },
          progress: { phase: 'idle', running: false, lastEventAt: at },
          worker: { running: false },
        },
      })
      if (finalized === null) return
      await store.appendEvent(id, {
        kind: outcome.status,
        text: report || outcome.status,
        unread,
      })
      if (wake === undefined || !unread) return
      const latest = await store.getTask(id)
      try {
        await wake({
          task: latest ?? finalized,
          text: `任务 ${id} ${outcome.status}：${report || outcome.status}`,
          sessionId: latest?.residentSessionId ?? finalized.residentSessionId ?? undefined,
        })
      } catch (error) {
        logger.warn?.('resident: cannot wake after %s: %o', outcome.status, error)
      }
    } catch (error) {
      logger.warn?.('resident: cannot settle task %s: %o', id, error)
    }
  }

  /**
   * Handle one session event for a tracked worker.
   * @param {Record<string, any>} session - event session.
   * @param {Record<string, any>} event - durable session event.
   * @returns {void}
   */
  function handleEvent(session, event) {
    const id = [...active.entries()].find(([, slot]) => slot.sessionId === session?.id)?.[0]
    if (id === undefined) return
    const slot = active.get(id)
    if (slot === undefined || slot.settled) return
    if (!Number.isInteger(event?.seq) || event.seq <= slot.briefSeq) return
    if (event.type === 'turn/start') {
      if (slot.turn === null) {
        slot.turn = event.data?.turn
        slot.lastText = ''
      }
      return
    }
    if (event.type === 'assistant/message') {
      if (slot.turn === null || event.data?.turn !== slot.turn) return
      const text = messageText(event.data?.message)
      if (text.length > 0) slot.lastText = text
      return
    }
    if (event.type === 'approval/asked') {
      if (typeof event.data?.id === 'string') slot.approvals.add(event.data.id)
      pauseTimer(slot)
      void setPending(slot, true)
      return
    }
    if (event.type === 'approval/decided') {
      if (typeof event.data?.id === 'string') slot.approvals.delete(event.data.id)
      slot.approvals.delete('recovered-approval')
      if (slot.approvals.size === 0) {
        void setPending(slot, false)
        resumeTimer(slot)
      }
      return
    }
    if (event.type === 'turn/end') {
      if (slot.turn === null || event.data?.turn !== slot.turn) return
      const outcome = turnOutcome(event.data?.reason, slot.lastText)
      void finish(id, outcome)
    }
  }

  /**
   * Replay a live worker's events after a restart.
   * @param {string} id - task id.
   * @param {Record<string, any>} task - running task.
   * @param {Record<string, any>} agent - live agent.
   * @returns {void}
   */
  function resume(id, task, agent) {
    const events = typeof agent?.session?.ownEvents === 'function' ? agent.session.ownEvents() : null
    if (!Array.isArray(events)) return false
    const slot = {
      id,
      agent,
      sessionId: agent.id,
      workspaceId: task.worker?.workspaceId,
      briefSeq: briefSeq(task),
      turn: null,
      lastText: '',
      approvals: new Set(),
      remainingMs: 1,
      deadline: Date.now() + 1,
      timer: undefined,
      settled: false,
    }
    slot.remainingMs = timeoutMs
    slot.deadline = Date.now() + slot.remainingMs
    active.set(id, slot)
    for (const event of events) {
      if (Number.isInteger(event?.seq) && event.seq > slot.briefSeq) handleEvent(agent.session, event)
      if (slot.settled) return true
    }
    if (task.pendingApproval === true && slot.approvals.size === 0) {
      slot.approvals.add('recovered-approval')
      void setPending(slot, true)
    }
    if (slot.approvals.size === 0) resumeTimer(slot)
    return true
  }

  return {
    /**
     * Reattach live workers left running by a previous process.
     * @returns {Promise<number>} recovered task count.
     */
    async recover() {
      const tasks = await store.listTasks()
      let count = 0
      for (const task of tasks) {
        if (task.status !== 'running') continue
        const sessionId = workerSessionId(task)
        const registry = agents()
        const agent = sessionId.length > 0 && typeof registry?.get === 'function' ? registry.get(sessionId) : undefined
        if (agent !== undefined && briefSeq(task) >= 0) {
          ensureSubscribed()
          if (resume(task.id, task, agent)) {
            count += 1
            continue
          }
        }
        await store.updateTask(task.id, {
          status: 'blocked',
          unread: true,
          pendingApproval: false,
          progress: { phase: 'idle', running: false, lastEventAt: new Date().toISOString() },
          worker: { running: false },
        })
        await store.appendEvent(task.id, { kind: 'interrupted', text: 'worker lost on restart', unread: true })
        count += 1
      }
      return count
    },

    /**
     * Dispatch one queued task to an ordinary workspace session.
     * @param {string} id - task id.
     * @param {{sessionId?: string, cwd?: string}} input - resident context.
     * @returns {Promise<Record<string, any>>} running task.
     */
    dispatch(id, input = {}) {
      return serial(async () => {
        const task = await store.getTask(id)
        if (task === null) throw failure('task-missing', `no resident task ${id}`)
        if (!['queued', 'blocked'].includes(task.status)) throw failure('task-not-dispatchable', `task ${id} is ${task.status}`)
        if (typeof task.brief !== 'string' || task.brief.trim().length === 0) throw failure('brief-missing', `task ${id} has no brief`)
        if (!WORKER_PRESETS.includes(task.preset)) throw failure('preset-invalid', `resident workers use ${WORKER_PRESETS.join('/')}`)
        if (task.preset === 'standard' && task.presetSource !== 'user') {
          throw failure('preset-not-allowed', `task ${id} selected standard without an explicit user choice`)
        }
        const cwd = taskCwd(task, input.cwd)
        if (typeof agents()?.create !== 'function') {
          throw failure('agents-unavailable', 'the host cannot create a worker session; the task stays queued')
        }
        if (typeof options.loadUserMessage !== 'function') {
          throw failure('message-unavailable', 'the host cannot build a worker brief')
        }
        const running = (await store.listTasks()).filter((entry) => entry.status === 'running').length
        if (running >= maxParallel) throw failure('too-many-running', `resident runs at most ${maxParallel} workers`)
        let created
        try {
          created = await createWorker({ cwd, preset: task.preset })
        } catch (error) {
          if (error?.code === 'workspace-acl') {
            const blocked = await store.updateTask(id, {
              status: 'blocked',
              unread: true,
              pendingApproval: false,
              progress: { phase: 'error', running: false, lastEventAt: new Date().toISOString() },
            })
            await store.appendEvent(id, {
              kind: 'blocked',
              text: `任务 ${id} blocked：workspace ACL denied ${cwd}`,
              unread: true,
            })
            try {
              await wake({
                task: blocked,
                text: `任务 ${id} blocked：workspace ACL denied ${cwd}`,
                sessionId: input.sessionId,
              })
            } catch (wakeError) {
              logger.warn?.('resident: cannot wake for %s: %o', id, wakeError)
            }
          }
          throw error
        }
        const { agent, workspace, dispose } = created
        const initialAgent = TASK_AGENTS.includes(task.agent) ? task.agent : 'athena'
        if (selectInitialAgent !== null) {
          try {
            await selectInitialAgent(agent, initialAgent, task)
          } catch (error) {
            logger.warn?.('resident: cannot select %s for %s: %o', initialAgent, agent.id, error)
            try {
              await store.appendEvent(id, {
                kind: 'agent-fallback',
                text: `cannot select ${initialAgent}; kept the default agent`,
                unread: false,
              })
            } catch (ledgerError) {
              logger.warn?.('resident: cannot record agent fallback for %s: %o', id, ledgerError)
            }
          }
        }
        try {
          const titles = sessionTitle()
          if (typeof titles?.rename === 'function') await titles.rename(agent.session, workerTitle(task))
        } catch (error) {
          logger.warn?.('resident: cannot rename worker %s: %o', agent.id, error)
        }
        ensureSubscribed()
        const briefAt = agent.session.seq
        let updated
        try {
          updated = await store.updateTask(id, {
            status: 'running',
            worker: {
              sessionId: agent.id,
              workspaceId: workspace.id,
              dispatchedAt: new Date().toISOString(),
              briefSeq: briefAt,
              running: true,
            },
            residentSessionId: input.sessionId ?? null,
            pendingApproval: false,
          })
          await store.appendEvent(id, { kind: 'dispatch', text: `worker ${agent.id} started`, unread: false })
        } catch (error) {
          try { agent.cancel?.({ kind: 'parent' }) } catch (cancelError) {
            logger.warn?.('resident: cannot cancel %s after a ledger failure: %o', agent.id, cancelError)
          }
          try {
            await workspace.detachSession?.(agent.id)
          } catch (detachError) {
            logger.warn?.('resident: cannot detach %s after a ledger failure: %o', agent.id, detachError)
          }
          await dispose()
          try {
            await store.updateTask(id, { status: 'failed', report: 'cannot record the dispatch', unread: true, pendingApproval: false })
          } catch (ledgerError) {
            logger.warn?.('resident: cannot mark %s failed: %o', id, ledgerError)
          }
          throw failure('dispatch-failed', `cannot record worker ${agent.id}: ${error?.message ?? String(error)}`)
        }
        const slot = {
          id,
          agent,
          sessionId: agent.id,
          workspaceId: workspace.id,
          briefSeq: briefAt,
          turn: null,
          lastText: '',
          approvals: new Set(),
          remainingMs: timeoutMs,
          deadline: Date.now() + timeoutMs,
          timer: undefined,
          settled: false,
        }
        active.set(id, slot)
        resumeTimer(slot)
        let createUserMessage
        try {
          createUserMessage = await options.loadUserMessage()
        } catch (error) {
          await finish(id, { status: 'failed', report: `cannot build the brief: ${error?.message ?? String(error)}` })
          return await store.getTask(id) ?? updated
        }
        if (typeof createUserMessage !== 'function') {
          await finish(id, { status: 'failed', report: 'cannot build the worker brief' })
          return await store.getTask(id) ?? updated
        }
        try {
          agent.followup(createUserMessage({
            content: [{ type: 'text', text: briefPrompt(task) }],
            source: { kind: 'user' },
          }))
        } catch (error) {
          await finish(id, { status: 'failed', report: `cannot send the brief: ${error?.message ?? String(error)}` })
          return await store.getTask(id) ?? updated
        }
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
        if (active.has(id)) {
          await finish(id, { status: 'cancelled', report: 'cancelled by the resident', cancel: 'user' })
        } else {
          await store.updateTask(id, { status: 'cancelled', pendingApproval: false })
          await store.appendEvent(id, { kind: 'cancelled', text: 'cancelled by the resident', unread: false })
        }
        return await store.getTask(id) ?? task
      })
    },

    /**
     * Stop timers and event routing without cancelling the user's workers.
     * @returns {Promise<void>} resolves always.
     */
    async close() {
      for (const slot of active.values()) {
        slot.settled = true
        if (slot.timer !== undefined) clearTimeout(slot.timer)
      }
      active.clear()
      if (unsubscribe !== null) unsubscribe()
      unsubscribe = null
      subscribed = false
    },

    /**
     * Number of workers this process is currently tracking.
     * @returns {number} live workers.
     */
    live() {
      return active.size
    },
  }
}

/**
 * The resident service.
 *
 * It is the only writer of the ledger and the only place that knows how a card
 * reply becomes a wake-up. The store owns bytes; this layer owns the contract
 * the page and the resident prompt share.
 */

import { statSync } from 'node:fs'
import path from 'node:path'

const CREATE_SCOPES = ['system', 'project']
const CREATE_AGENTS = ['athena', 'metis', 'hephaestus']
const CREATE_PRESETS = ['hnflow', 'standard']

function createFailure(code, message) {
  return Object.assign(new Error(message), { code })
}

function canonical(value) {
  const resolved = path.resolve(value)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

function existingDirectory(value) {
  try {
    return statSync(value).isDirectory()
  } catch {
    return false
  }
}

/**
 * Create the resident service.
 * @param {{
 *   store: Record<string, any>,
 *   wake?: (input: {task: Record<string, any>, text: string, sessionId?: string}) => Promise<boolean | {woke?: boolean, reason?: string}> | boolean | {woke?: boolean, reason?: string},
 *   dispatch?: Record<string, any>,
 *   memory?: Record<string, any>,
 *   settings?: Record<string, any>,
 *   session?: Record<string, any>,
 *   threads?: Record<string, any>,
 *   logger?: Record<string, any>,
 * }} options - wiring.
 * @returns {Record<string, any>} service.
 */
export function createResidentService(options) {
  const store = options.store
  const logger = options.logger ?? {}
  const wake = options.wake
  const dispatcher = options.dispatch
  const memory = options.memory
  const settings = options.settings
  const session = options.session
  const threads = options.threads
  /** @type {Promise<void> | null} */
  let opening = null

  /**
   * Reject task creation that could dispatch into the wrong scope. The store
   * normalizes old rows; new rows must already be valid.
   * @param {Record<string, any>} input - create input.
   * @returns {void}
   */
  function validateCreate(input) {
    const scope = input.scope === undefined ? 'system' : input.scope
    if (!CREATE_SCOPES.includes(scope)) throw createFailure('scope-invalid', `unknown task scope: ${String(scope)}`)
    const agent = input.agent === undefined ? 'athena' : input.agent
    if (!CREATE_AGENTS.includes(agent)) throw createFailure('agent-invalid', `unknown task agent: ${String(agent)}`)
    const preset = input.preset === undefined ? 'hnflow' : input.preset
    if (!CREATE_PRESETS.includes(preset)) throw createFailure('preset-invalid', `unknown task preset: ${String(preset)}`)
    if (preset === 'standard' && input.presetSource !== 'user') {
      throw createFailure('preset-not-allowed', 'standard workers need an explicit user choice')
    }
    const cwd = typeof input.cwd === 'string' ? input.cwd.trim() : ''
    if (scope === 'project') {
      if (cwd.length === 0) throw createFailure('cwd-missing', 'project tasks need a cwd')
      if (!path.isAbsolute(cwd)) throw createFailure('cwd-invalid', `project cwd must be absolute: ${cwd}`)
      if (!existingDirectory(cwd)) throw createFailure('cwd-invalid', `project cwd is not a directory: ${cwd}`)
      return
    }
    if (cwd.length === 0) return
    if (!path.isAbsolute(cwd) || !existingDirectory(cwd)) throw createFailure('cwd-invalid', `system cwd is not a directory: ${cwd}`)
    const configured = settings?.current?.()?.workspaceDirEffective
    if (typeof configured === 'string' && configured.length > 0 && canonical(cwd) !== canonical(configured)) {
      throw createFailure('cwd-not-system', `system tasks must stay in ${configured}`)
    }
  }

  return {
    /** The memory surface, when the P2 row is wired. */
    memory,
    /** The persisted user choices, when the settings row is wired. */
    settings,
    /** The Work Thread surface, when M30a is wired. */
    threads,
    /**
     * Read the settings page document.
     * @returns {Promise<Record<string, any>>} view.
     */
    async readSettings() {
      if (settings === undefined || settings === null) {
        throw Object.assign(new Error('the resident settings seam is not wired'), { code: 'settings-unavailable' })
      }
      return settings.current()
    },
    /**
     * Persist and apply settings changes.
     * @param {Record<string, any>} patch - memoryDir/allowInRepo.
     * @returns {Promise<Record<string, any>>} view.
     */
    async saveSettings(patch) {
      if (settings === undefined || settings === null) {
        throw Object.assign(new Error('the resident settings seam is not wired'), { code: 'settings-unavailable' })
      }
      return settings.save(patch)
    },
    /**
     * Open the ledger and recover workers left running by a previous process.
     * @returns {Promise<void>} resolves once readable.
     */
    async open() {
      if (opening === null) {
        opening = (async () => {
          await store.open()
          await dispatcher?.recover?.()
          await memory?.open?.()
          await threads?.open?.()
        })().catch((error) => {
          opening = null
          throw error
        })
      }
      return opening
    },

    /**
     * Dispose live workers; the file store keeps nothing open.
     * @returns {Promise<void>} resolves always.
     */
    async close() {
      opening = null
      await dispatcher?.close?.()
    },

    /**
     * Every task, newest activity first.
     * @returns {Promise<Record<string, any>[]>} tasks.
     */
    listTasks() {
      return store.listTasks()
    },

    /**
     * One task, or null.
     * @param {string} id - task id.
     * @returns {Promise<Record<string, any> | null>} task.
     */
    getTask(id) {
      return store.getTask(id)
    },

    /**
     * Create a task.
     * @param {Record<string, any>} input - title/brief/preset/cwd.
     * @returns {Promise<Record<string, any>>} task.
     */
    createTask(input) {
      validateCreate(input ?? {})
      return store.createTask(input)
    },

    /**
     * Patch card-level fields.
     * @param {string} id - task id.
     * @param {Record<string, any>} patch - status/report/worker/pendingApproval/unread.
     * @returns {Promise<Record<string, any>>} task.
     */
    updateTask(id, patch) {
      return store.updateTask(id, patch)
    },

    /**
     * Record a dispatch or worker event.
     * @param {string} id - task id.
     * @param {{kind: string, text: string, unread?: boolean}} event - event.
     * @returns {Promise<Record<string, any>>} task.
     */
    recordEvent(id, event) {
      return store.appendEvent(id, event)
    },

    /**
     * Clear the card's unread flag.
     * @param {string} id - task id.
     * @returns {Promise<Record<string, any>>} task.
     */
    markRead(id) {
      return store.markRead(id)
    },

    /**
     * Start one worker for a queued task.
     * @param {string} id - task id.
     * @param {{parent?: unknown, sessionId?: string, cwd?: string}} input - resident context.
     * @returns {Promise<Record<string, any>>} running task.
     */
    dispatch(id, input) {
      if (dispatcher === undefined) {
        throw Object.assign(new Error('the resident dispatch seam is not wired'), { code: 'dispatch-unavailable' })
      }
      return dispatcher.dispatch(id, input)
    },

    /**
     * Cancel a task and release its worker.
     * @param {string} id - task id.
     * @returns {Promise<Record<string, any>>} cancelled task.
     */
    cancel(id) {
      if (dispatcher === undefined) {
        throw Object.assign(new Error('the resident dispatch seam is not wired'), { code: 'dispatch-unavailable' })
      }
      return dispatcher.cancel(id)
    },

    /**
     * Ensure a Zeus session; `forceNew` always creates a fresh one.
     * @param {{sessionId?: string, forceNew?: boolean}} [input] - optional requested session.
     * @returns {Promise<Record<string, any>>} `{sessionId, created, cwd}`.
     */
    bootstrapSession(input) {
      if (session === undefined || session === null || typeof session.ensure !== 'function') {
        throw Object.assign(new Error('the resident session seam is not wired'), { code: 'session-unavailable' })
      }
      return session.ensure(input)
    },

    /**
     * Store a human reply, then try to wake the resident session.
     *
     * The write happens even when no wake seam exists or the wake fails: the
     * message is never lost, and the card stays unread for the next human turn.
     * @param {string} id - task id.
     * @param {string} text - reply text.
     * @param {{sessionId?: string}} [options] - resident session to wake.
     * @returns {Promise<{task: Record<string, any>, woke: boolean, wakeReason: string | null}>} result.
     */
    async reply(id, text, options = {}) {
      const task = await store.reply(id, text)
      let woke = false
      let wakeReason = wake === undefined ? 'no-wake' : null
      if (typeof wake === 'function') {
        try {
          const outcome = await wake({ task, text, sessionId: options.sessionId })
          woke = outcome === true || outcome?.woke === true
          wakeReason = woke ? null : String(outcome?.reason ?? 'wake-failed')
        } catch (error) {
          wakeReason = 'wake-failed'
          logger.warn?.('resident: the wake-up failed; the reply stays on the card: %o', error)
        }
      }
      return { task, woke, wakeReason }
    },
  }
}

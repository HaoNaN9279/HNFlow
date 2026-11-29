/**
 * The resident task ledger.
 *
 * One JSON document (`tasks.json`) under the resident root, written atomically
 * and mutated through a single promise chain. The ledger is small (the resident
 * keeps a handful of live tasks), so one file keeps list and update consistent
 * without a database or a second index that could drift.
 *
 * Task events are append-only and capped: a card shows the latest event, and
 * the full line stays in the event list for the next session to recover what
 * happened without reading the worker transcript.
 */

import { mkdir } from 'node:fs/promises'
import path from 'node:path'

import { readJsonOrNull, writeJson } from '../files.js'
import { RESIDENT_DEFAULTS } from './config.js'

/** Durable ledger shape version. */
export const LEDGER_VERSION = 1

/** Task states the card understands. */
export const TASK_STATUSES = Object.freeze(['queued', 'running', 'waiting', 'blocked', 'done', 'failed', 'cancelled'])

const TASK_ID = /^RT-\d{4,}$/u
const SETTLED_STATUSES = new Set(['blocked', 'done', 'failed', 'cancelled'])

/** Task work scopes. */
export const TASK_SCOPES = Object.freeze(['system', 'project'])
/** Where the task preset came from. */
export const PRESET_SOURCES = Object.freeze(['default', 'user'])
/** Initial worker agents a task may request. */
export const TASK_AGENTS = Object.freeze(['athena', 'metis', 'hephaestus'])

/** Empty card-side chat summary. */
export function emptyChat() {
  return { lastUser: '', lastAssistant: '', lastEventType: '', updatedAt: null }
}

/** Empty card-side progress. */
export function emptyProgress() {
  return { phase: 'idle', running: false, turn: null, lastEventAt: null }
}

/**
 * Keep a report inside the card budget.
 * @param {unknown} value - report text.
 * @returns {string} at most `reportMaxLines` lines.
 */
function clampReport(value) {
  const lines = String(value).split('\n')
  return lines.slice(0, RESIDENT_DEFAULTS.reportMaxLines).join('\n')
}

/**
 * Clamp a chat summary to 500 characters.
 * @param {unknown} value - text.
 * @returns {string} clamped text.
 */
function clampText(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text.length > 500 ? text.slice(0, 500) : text
}

/**
 * Merge one sparse telemetry patch into a task.
 * @param {Record<string, any>} task - stored task.
 * @param {{chat?: Record<string, any>, progress?: Record<string, any>, worker?: Record<string, any>}} [patch] - view fields.
 * @returns {void}
 */
function mergeTelemetry(task, patch) {
  if (patch?.chat !== undefined) task.chat = { ...emptyChat(), ...(task.chat ?? {}), ...patch.chat }
  if (patch?.progress !== undefined) task.progress = { ...emptyProgress(), ...(task.progress ?? {}), ...patch.progress }
  if (patch?.worker !== undefined) {
    const base = typeof task.worker === 'string'
      ? { sessionId: task.worker }
      : (task.worker !== null && typeof task.worker === 'object' ? task.worker : {})
    task.worker = { ...base, ...patch.worker }
  }
  if ('lastUser' in (patch?.chat ?? {})) task.chat.lastUser = clampText(task.chat.lastUser)
  if ('lastAssistant' in (patch?.chat ?? {})) task.chat.lastAssistant = clampText(task.chat.lastAssistant)
}

/**
 * Build the empty ledger.
 * @returns {{version: number, next: number, tasks: Record<string, any>}} ledger.
 */
export function emptyLedger() {
  return { version: LEDGER_VERSION, next: 1, tasks: {} }
}

/**
 * Validate and normalize a persisted ledger.
 * @param {unknown} value - parsed JSON, possibly null.
 * @returns {{version: number, next: number, tasks: Record<string, any>}} ledger.
 * @throws {Error} `ledger-invalid` when the file is not a ledger.
 */
export function parseLedger(value) {
  if (value === null || value === undefined) return emptyLedger()
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw failure('ledger-invalid', 'resident ledger must be an object')
  }
  const source = /** @type {Record<string, any>} */ (value)
  if (source.version !== undefined && source.version !== LEDGER_VERSION) {
    throw failure('ledger-invalid', `unsupported resident ledger version: ${String(source.version)}`)
  }
  if (source.tasks === null || typeof source.tasks !== 'object' || Array.isArray(source.tasks)) {
    throw failure('ledger-invalid', 'resident ledger.tasks must be an object')
  }
  const tasks = /** @type {Record<string, any>} */ (source.tasks)
  let highest = 0
  for (const [id, task] of Object.entries(tasks)) {
    if (!TASK_ID.test(id)) throw failure('ledger-invalid', `resident ledger has an invalid task id: ${id}`)
    if (task === null || typeof task !== 'object' || Array.isArray(task)) {
      throw failure('ledger-invalid', `resident task ${id} must be an object`)
    }
    if (!TASK_STATUSES.includes(task.status)) {
      throw failure('ledger-invalid', `resident task ${id} has an unknown status: ${String(task.status)}`)
    }
    if (!Array.isArray(task.events)) {
      throw failure('ledger-invalid', `resident task ${id} must keep its events in an array`)
    }
    task.chat = { ...emptyChat(), ...(task.chat ?? {}) }
    task.progress = { ...emptyProgress(), ...(task.progress ?? {}) }
    task.scope = TASK_SCOPES.includes(task.scope) ? task.scope : 'system'
    task.presetSource = PRESET_SOURCES.includes(task.presetSource) ? task.presetSource : 'default'
    task.agent = TASK_AGENTS.includes(task.agent) ? task.agent : 'athena'
    highest = Math.max(highest, Number(id.slice(3)))
  }
  const storedNext = Number.isInteger(source.next) && source.next > 0 ? source.next : 1
  return { version: LEDGER_VERSION, next: Math.max(storedNext, highest + 1), tasks }
}

/**
 * Create the ledger store.
 * @param {{
 *   root: string,
 *   now?: () => string,
 *   logger?: Record<string, any>,
 * }} options - wiring. `now` is injected by tests.
 * @returns {Record<string, any>} store.
 */
export function createResidentStore(options) {
  const root = path.resolve(options.root)
  const file = path.join(root, 'tasks.json')
  const now = options.now ?? (() => new Date().toISOString())
  const logger = options.logger ?? {}
  /** @type {{version: number, next: number, tasks: Record<string, any>} | null} */
  let ledger = null
  /** @type {Promise<unknown>} */
  let queue = Promise.resolve()

  /**
   * Run one mutation after every earlier one, even when an earlier call threw.
   * @template T
   * @param {() => Promise<T>} work - mutation.
   * @returns {Promise<T>} result.
   */
  const serial = (work) => {
    const run = queue.then(work, work)
    queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  /**
   * Load the ledger once.
   * @returns {Promise<{version: number, next: number, tasks: Record<string, any>}>} ledger.
   */
  async function load() {
    if (ledger === null) ledger = parseLedger(await readJsonOrNull(file))
    return ledger
  }

  /**
   * Persist the current ledger.
   * @returns {Promise<void>} resolves once durable.
   */
  async function save() {
    await writeJson(file, ledger)
  }

  /**
   * Find a task or fail with the route-mappable code.
   * @param {string} id - task id.
   * @returns {Record<string, any>} task reference inside the ledger.
   */
  function taskOrThrow(id) {
    const task = ledger?.tasks?.[id]
    if (task === undefined) throw failure('task-missing', `no resident task ${id}`)
    return task
  }

  /**
   * Append one event and update the card fields in place.
   * @param {Record<string, any>} task - ledger task.
   * @param {{kind: string, text: string, unread?: boolean}} event - event.
   * @returns {Record<string, any>} the same task.
   */
  function append(task, event) {
    const entry = {
      at: now(),
      kind: requireText(event.kind, 'event.kind'),
      text: requireText(event.text, 'event.text'),
    }
    task.events.push(entry)
    if (task.events.length > RESIDENT_DEFAULTS.maxEvents) {
      task.events.splice(0, task.events.length - RESIDENT_DEFAULTS.maxEvents)
    }
    task.lastEvent = entry
    task.updatedAt = entry.at
    if (event.unread === true) task.unread = true
    return task
  }

  return {
    /** Root of the resident store. */
    root,

    /**
     * Create the directory and read the ledger.
     * @returns {Promise<void>} resolves once readable.
     */
    open() {
      return serial(async () => {
        await mkdir(root, { recursive: true })
        await load()
      })
    },

    /**
     * Every task, newest activity first.
     * @returns {Promise<Record<string, any>[]>} tasks.
     */
    listTasks() {
      return serial(async () => {
        const current = await load()
        return Object.values(current.tasks)
          .map(clone)
          .sort((left, right) => {
            const byTime = String(right.updatedAt).localeCompare(String(left.updatedAt))
            return byTime === 0 ? String(right.id).localeCompare(String(left.id)) : byTime
          })
      })
    },

    /**
     * Read one task.
     * @param {string} id - task id.
     * @returns {Promise<Record<string, any> | null>} task or null.
     */
    getTask(id) {
      return serial(async () => {
        const current = await load()
        const task = current.tasks[id]
        return task === undefined ? null : clone(task)
      })
    },

    /**
     * Record a new task and allocate `RT-xxxx`.
     * @param {{title: string, brief?: string, preset?: string, scope?: string, presetSource?: string, agent?: string, cwd?: string}} input - task.
     * @returns {Promise<Record<string, any>>} created task.
     */
    createTask(input) {
      return serial(async () => {
        const current = await load()
        const at = now()
        const id = `RT-${String(current.next).padStart(4, '0')}`
        const brief = typeof input?.brief === 'string' ? input.brief.trim() : ''
        if (brief.length > RESIDENT_DEFAULTS.briefMaxChars) {
          throw failure('brief-too-long', `a resident brief is limited to ${RESIDENT_DEFAULTS.briefMaxChars} characters`)
        }
        const scope = TASK_SCOPES.includes(input?.scope) ? input.scope : 'system'
        const presetSource = PRESET_SOURCES.includes(input?.presetSource) ? input.presetSource : 'default'
        const agent = TASK_AGENTS.includes(input?.agent) ? input.agent : 'athena'
        const task = {
          id,
          title: requireText(input?.title, 'title'),
          brief,
          status: 'queued',
          scope,
          preset: typeof input?.preset === 'string' && input.preset.trim().length > 0 ? input.preset.trim() : 'hnflow',
          presetSource,
          agent,
          cwd: typeof input?.cwd === 'string' ? input.cwd.trim() : '',
          worker: null,
          residentSessionId: null,
          report: null,
          pendingApproval: false,
          unread: false,
          lastEvent: null,
          chat: emptyChat(),
          progress: emptyProgress(),
          events: [],
          createdAt: at,
          updatedAt: at,
        }
        current.tasks[id] = task
        current.next += 1
        await save()
        logger.info?.('resident: created task %s', id)
        return clone(task)
      })
    },

    /**
     * Patch card-level fields.
     * @param {string} id - task id.
     * @param {{status?: string, worker?: Record<string, any> | null, residentSessionId?: string | null, report?: string | null, pendingApproval?: boolean, unread?: boolean}} patch - fields.
     * @returns {Promise<Record<string, any>>} updated task.
     */
    updateTask(id, patch) {
      return serial(async () => {
        await load()
        const task = taskOrThrow(id)
        if (patch?.status !== undefined) {
          if (!TASK_STATUSES.includes(patch.status)) throw failure('status-invalid', `unknown resident status: ${String(patch.status)}`)
          task.status = patch.status
        }
        if (patch?.worker !== undefined) {
          if (patch.worker === null) task.worker = null
          else if (typeof patch.worker === 'string') task.worker = patch.worker
          else {
            task.worker = {
              ...(task.worker !== null && typeof task.worker === 'object' ? task.worker : {}),
              ...clone(patch.worker),
            }
          }
        }
        if (patch?.residentSessionId !== undefined) {
          task.residentSessionId = patch.residentSessionId === null ? null : String(patch.residentSessionId)
        }
        if (patch?.report !== undefined) task.report = patch.report === null ? null : clampReport(patch.report)
        if (patch?.pendingApproval !== undefined) task.pendingApproval = patch.pendingApproval === true
        if (patch?.progress !== undefined) mergeTelemetry(task, { progress: patch.progress })
        if (patch?.unread !== undefined) task.unread = patch.unread === true
        task.updatedAt = now()
        await save()
        return clone(task)
      })
    },

    /**
     * Append an event; a fresh event marks the card unread by default.
     * @param {string} id - task id.
     * @param {{kind: string, text: string, unread?: boolean}} event - event.
     * @returns {Promise<Record<string, any>>} updated task.
     */
    appendEvent(id, event) {
      return serial(async () => {
        await load()
        const task = taskOrThrow(id)
        append(task, { ...event, unread: event?.unread ?? true })
        await save()
        return clone(task)
      })
    },

    /**
     * Append a human reply to the card.
     * @param {string} id - task id.
     * @param {string} text - reply text.
     * @returns {Promise<Record<string, any>>} updated task.
     */
    reply(id, text) {
      return serial(async () => {
        await load()
        const task = taskOrThrow(id)
        append(task, { kind: 'reply', text: requireText(text, 'text'), unread: true })
        await save()
        return clone(task)
      })
    },

    /**
     * Patch the bounded session view shown on the card.
     * @param {string} id - task id.
     * @param {{chat?: Record<string, any>, progress?: Record<string, any>, worker?: Record<string, any>}} patch - view fields.
     * @returns {Promise<Record<string, any>>} updated task.
     */
    updateTelemetry(id, patch) {
      return serial(async () => {
        await load()
        const task = taskOrThrow(id)
        if (SETTLED_STATUSES.has(task.status)) throw failure('task-settled', `resident task ${id} is already ${task.status}`)
        mergeTelemetry(task, patch)
        task.updatedAt = now()
        await save()
        return clone(task)
      })
    },

    /**
     * Write the final telemetry and status in one serial transaction.
     * @param {string} id - task id.
     * @param {{
     *   status: string,
     *   report?: string | null,
     *   unread?: boolean,
     *   pendingApproval?: boolean,
     *   expectedStatus?: string,
     *   telemetry?: {chat?: Record<string, any>, progress?: Record<string, any>, worker?: Record<string, any>},
     * }} input - final state.
     * @returns {Promise<Record<string, any> | null>} updated task, or null when `expectedStatus` no longer matches.
     */
    finalizeTask(id, input) {
      return serial(async () => {
        await load()
        const task = taskOrThrow(id)
        if (input?.expectedStatus !== undefined && task.status !== input.expectedStatus) return null
        if (task.status === 'cancelled') return null
        if (!TASK_STATUSES.includes(input?.status)) throw failure('status-invalid', `unknown resident status: ${String(input?.status)}`)
        mergeTelemetry(task, input.telemetry)
        task.status = input.status
        if (input.report !== undefined) task.report = input.report === null ? null : clampReport(input.report)
        if (input.unread !== undefined) task.unread = input.unread === true
        if (input.pendingApproval !== undefined) task.pendingApproval = input.pendingApproval === true
        task.updatedAt = now()
        await save()
        return clone(task)
      })
    },

    /**
     * Clear the unread flag.
     * @param {string} id - task id.
     * @returns {Promise<Record<string, any>>} updated task.
     */
    markRead(id) {
      return serial(async () => {
        await load()
        const task = taskOrThrow(id)
        task.unread = false
        await save()
        return clone(task)
      })
    },
  }
}

/**
 * Require a non-empty string.
 * @param {unknown} value - candidate.
 * @param {string} name - field name for the message.
 * @returns {string} trimmed value.
 */
function requireText(value, name) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw failure('field-required', `${name} is required`)
  }
  return value.trim()
}

/**
 * Deep copy one JSON value; ledger callers must never hold a live reference.
 * @param {unknown} value - value.
 * @returns {any} copy.
 */
function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

/**
 * Build a coded error.
 * @param {string} code - stable code.
 * @param {string} message - human message.
 * @returns {Error} error.
 */
function failure(code, message) {
  return Object.assign(new Error(message), { code })
}

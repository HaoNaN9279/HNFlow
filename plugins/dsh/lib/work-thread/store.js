/**
 * The Work Thread ledger.
 *
 * One JSON document under the resident root. A Thread is a view over work, not
 * a second task state machine: phase/agent/session live here, task status stays
 * in the task ledger.
 */

import { mkdir } from 'node:fs/promises'
import path from 'node:path'

import { readJsonOrNull, writeJson } from '../files.js'

/** Durable ledger shape version. */
export const THREAD_VERSION = 1

/** Phases a Thread can be in. */
export const THREAD_PHASES = Object.freeze(['design', 'implement', 'review', 'deliver'])

/** Interaction modes. */
export const THREAD_MODES = Object.freeze(['foreground', 'background', 'gate'])

/** Explicit triggers that may change the active agent. */
export const ROUTE_TRIGGERS = Object.freeze(['user', 'phase', 'blocked', 'design', 'gate'])

const THREAD_ID = /^WT-\d{4,}$/u

/**
 * Build an error with a machine-readable code.
 * @param {string} code - error code.
 * @param {string} message - readable text.
 * @returns {Error} coded error.
 */
export function failure(code, message) {
  return Object.assign(new Error(message), { code })
}

/**
 * Whether a value is a plain object.
 * @param {unknown} value - candidate.
 * @returns {boolean} true for objects.
 */
function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Trim and cap one optional string.
 * @param {unknown} value - candidate.
 * @param {number} max - cap.
 * @returns {string} normalized string.
 */
function text(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

/**
 * Empty ledger.
 * @returns {{version: number, next: number, threads: Record<string, any>}} ledger.
 */
export function emptyThreadLedger() {
  return { version: THREAD_VERSION, next: 1, threads: {} }
}

/**
 * Validate and normalize a stored ledger.
 * @param {unknown} value - parsed JSON.
 * @returns {{version: number, next: number, threads: Record<string, any>}} ledger.
 * @throws {Error} `thread-ledger-invalid`.
 */
export function parseThreadLedger(value) {
  if (value === null || value === undefined) return emptyThreadLedger()
  if (!isObject(value)) throw failure('thread-ledger-invalid', 'work-thread ledger must be an object')
  const source = /** @type {Record<string, any>} */ (value)
  if (source.version !== undefined && source.version !== THREAD_VERSION) {
    throw failure('thread-ledger-invalid', `unsupported work-thread ledger version: ${String(source.version)}`)
  }
  if (!isObject(source.threads)) throw failure('thread-ledger-invalid', 'work-thread ledger.threads must be an object')
  const threads = /** @type {Record<string, any>} */ (source.threads)
  let highest = 0
  for (const [id, thread] of Object.entries(threads)) {
    if (!THREAD_ID.test(id)) throw failure('thread-ledger-invalid', `invalid thread id: ${id}`)
    if (!isObject(thread)) throw failure('thread-ledger-invalid', `thread ${id} must be an object`)
    if (!THREAD_PHASES.includes(thread.phase)) {
      throw failure('thread-ledger-invalid', `thread ${id} has an unknown phase: ${String(thread.phase)}`)
    }
    if (!THREAD_MODES.includes(thread.mode)) {
      throw failure('thread-ledger-invalid', `thread ${id} has an unknown mode: ${String(thread.mode)}`)
    }
    highest = Math.max(highest, Number(id.slice(3)))
  }
  const storedNext = Number.isInteger(source.next) && source.next > 0 ? source.next : 1
  return { version: THREAD_VERSION, next: Math.max(storedNext, highest + 1), threads }
}

/**
 * Create the Thread store.
 * @param {{root: string, now?: () => string, logger?: Record<string, any>}} options - wiring.
 * @returns {Record<string, any>} store.
 */
export function createWorkThreadStore(options) {
  const root = path.resolve(options.root)
  const file = path.join(root, 'threads.json')
  const now = options.now ?? (() => new Date().toISOString())
  const logger = options.logger ?? {}
  /** @type {{version: number, next: number, threads: Record<string, any>} | null} */
  let ledger = null
  /** @type {Promise<unknown>} */
  let queue = Promise.resolve()

  /**
   * Serialize one mutation.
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
   * @returns {Promise<Record<string, any>>} ledger.
   */
  const load = async () => {
    if (ledger !== null) return ledger
    await mkdir(root, { recursive: true })
    ledger = parseThreadLedger(await readJsonOrNull(file))
    return ledger
  }

  /**
   * Persist the ledger.
   * @param {Record<string, any>} value - ledger.
   * @returns {Promise<void>} resolves when written.
   */
  const persist = async (value) => {
    await writeJson(file, value)
    ledger = value
  }

  /**
   * Read one thread.
   * @param {string} id - thread id.
   * @returns {Promise<Record<string, any> | null>} thread.
   */
  const get = async (id) => {
    const value = await load()
    return value.threads[id] ?? null
  }

  return {
    file,
    /**
     * Open/validate the ledger.
     * @returns {Promise<void>} resolves when readable.
     */
    async open() {
      await load()
    },
    /**
     * List threads newest first.
     * @returns {Promise<Record<string, any>[]>} threads.
     */
    async list() {
      const value = await load()
      return Object.values(value.threads).sort((left, right) => {
        const delta = String(right.updatedAt).localeCompare(String(left.updatedAt))
        return delta !== 0 ? delta : String(right.id).localeCompare(String(left.id))
      })
    },
    get,
    /**
     * Create a thread.
     * @param {Record<string, any>} input - fields.
     * @returns {Promise<Record<string, any>>} created thread.
     */
    async create(input) {
      const goal = text(input.goal, 2000)
      if (goal.length === 0) throw failure('field-required', 'goal is required')
      const phase = input.phase ?? 'design'
      const mode = input.mode ?? 'foreground'
      if (!THREAD_PHASES.includes(phase)) throw failure('phase-invalid', `phase must be one of ${THREAD_PHASES.join(', ')}`)
      if (!THREAD_MODES.includes(mode)) throw failure('mode-invalid', `mode must be one of ${THREAD_MODES.join(', ')}`)
      return serial(async () => {
        const value = await load()
        const id = `WT-${String(value.next).padStart(4, '0')}`
        const at = now()
        const thread = {
          id,
          goal,
          project: text(input.project, 500),
          workspace: text(input.workspace, 1000),
          phase,
          mode,
          activeAgent: text(input.activeAgent, 100) || 'Athena',
          activeSessionId: text(input.activeSessionId, 200) || null,
          taskRef: text(input.taskRef, 100),
          designRef: text(input.designRef, 500),
          planRevision: Number.isInteger(input.planRevision) ? input.planRevision : null,
          pendingDecision: null,
          lastReport: '',
          handoff: null,
          lastHandoff: null,
          createdAt: at,
          updatedAt: at,
        }
        value.next += 1
        value.threads[id] = thread
        await persist(value)
        return thread
      })
    },
    /**
     * Patch one thread.
     * @param {string} id - thread id.
     * @param {Record<string, any>} patch - allowed fields.
     * @returns {Promise<Record<string, any>>} updated thread.
     */
    async update(id, patch) {
      return serial(async () => {
        const value = await load()
        const thread = value.threads[id]
        if (thread === undefined) throw failure('thread-missing', `no work thread ${id}`)
        const next = { ...thread }
        if (patch.phase !== undefined) {
          if (!THREAD_PHASES.includes(patch.phase)) throw failure('phase-invalid', `phase must be one of ${THREAD_PHASES.join(', ')}`)
          next.phase = patch.phase
        }
        if (patch.mode !== undefined) {
          if (!THREAD_MODES.includes(patch.mode)) throw failure('mode-invalid', `mode must be one of ${THREAD_MODES.join(', ')}`)
          next.mode = patch.mode
        }
        for (const [field, max] of [['project', 500], ['workspace', 1000], ['taskRef', 100], ['designRef', 500], ['lastReport', 2000]]) {
          if (patch[field] !== undefined) next[field] = text(patch[field], max)
        }
        if (patch.planRevision !== undefined) {
          next.planRevision = Number.isInteger(patch.planRevision) ? patch.planRevision : null
        }
        if (patch.pendingDecision !== undefined) {
          next.pendingDecision = isObject(patch.pendingDecision)
            ? {
              text: text(patch.pendingDecision.text, 1000),
              options: Array.isArray(patch.pendingDecision.options)
                ? patch.pendingDecision.options.map((item) => text(item, 300)).filter((item) => item.length > 0).slice(0, 8)
                : [],
              createdAt: now(),
            }
            : null
        }
        next.updatedAt = now()
        value.threads[id] = next
        await persist(value)
        return next
      })
    },
    /**
     * Store a handoff or consume it after a route.
     * @param {string} id - thread id.
     * @param {{handoff?: Record<string, any> | null, lastHandoff?: Record<string, any> | null, activeAgent?: string, activeSessionId?: string | null, phase?: string}} patch - route state.
     * @returns {Promise<Record<string, any>>} updated thread.
     */
    async routeState(id, patch) {
      return serial(async () => {
        const value = await load()
        const thread = value.threads[id]
        if (thread === undefined) throw failure('thread-missing', `no work thread ${id}`)
        const next = { ...thread }
        if (patch.handoff !== undefined) next.handoff = patch.handoff
        if (patch.lastHandoff !== undefined) next.lastHandoff = patch.lastHandoff
        if (patch.activeAgent !== undefined) next.activeAgent = patch.activeAgent
        if (patch.activeSessionId !== undefined) next.activeSessionId = patch.activeSessionId
        if (patch.phase !== undefined) {
          if (!THREAD_PHASES.includes(patch.phase)) throw failure('phase-invalid', `phase must be one of ${THREAD_PHASES.join(', ')}`)
          next.phase = patch.phase
        }
        next.updatedAt = now()
        value.threads[id] = next
        await persist(value)
        return next
      })
    },
    logger,
  }
}

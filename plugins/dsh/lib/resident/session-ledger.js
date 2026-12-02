/**
 * Cross-session index for the resident agent.
 *
 * Zeus needs to know which main-agent conversations exist per workspace and
 * what they are doing, but it must not copy transcripts. This ledger keeps one
 * short summary per live session under the resident root. It is an index, not a
 * second source of truth: tasks, designs and git still win.
 */

import { mkdir } from 'node:fs/promises'
import path from 'node:path'

import { readJsonOrNull, writeJson } from '../files.js'

/** Durable ledger shape version. */
export const SESSIONS_VERSION = 1

const MAX_SUMMARY = 500

/**
 * Canonical workspace key used in the ledger.
 * @param {unknown} value - absolute cwd.
 * @returns {string} forward-slash path, or '' when unusable.
 */
export function canonicalWorkspace(value) {
  if (typeof value !== 'string' || value.trim().length === 0) return ''
  const absolute = /^[A-Za-z]:[\\/]/u.test(value) ? path.win32.resolve(value) : path.resolve(value)
  const normalized = absolute.replace(/\\/gu, '/')
  return /^[A-Za-z]:\//u.test(normalized) ? normalized.toLowerCase() : normalized
}

/**
 * Clamp a session summary.
 * @param {unknown} value - text.
 * @returns {string} at most 500 characters.
 */
function clampSummary(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text.length > MAX_SUMMARY ? text.slice(0, MAX_SUMMARY) : text
}

/**
 * Pull text blocks out of a host message.
 * @param {unknown} message - message or event data.
 * @returns {string} plain text.
 */
export function messageSummary(message) {
  const value = /** @type {Record<string, any>} */ (message ?? {})
  const content = value.content
  if (typeof content === 'string') return content.trim()
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (block?.type === 'text' && typeof block.text === 'string') parts.push(block.text)
  }
  return parts.join('\n').trim()
}

/**
 * Empty entry.
 * @param {string} id - session id.
 * @param {string} agent - agent name or unknown.
 * @param {string} title - display title.
 * @param {string} at - ISO timestamp.
 * @returns {Record<string, any>} entry.
 */
function entry(id, agent, title, at) {
  return {
    id,
    agent,
    title,
    taskId: null,
    designRef: null,
    state: 'active',
    lastSummary: '',
    lastActive: at,
  }
}

/**
 * Validate and normalize a persisted ledger.
 * @param {unknown} value - parsed JSON.
 * @returns {{version: number, workspaces: Record<string, any>}} ledger.
 * @throws {Error} `sessions-ledger-invalid` when malformed.
 */
export function parseSessionLedger(value) {
  if (value === null || value === undefined) return { version: SESSIONS_VERSION, workspaces: {} }
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw failure('sessions-ledger-invalid', 'session ledger must be an object')
  }
  const source = /** @type {Record<string, any>} */ (value)
  if (source.version !== SESSIONS_VERSION) {
    throw failure('sessions-ledger-invalid', `unsupported session ledger version: ${String(source.version)}`)
  }
  if (source.workspaces === null || typeof source.workspaces !== 'object' || Array.isArray(source.workspaces)) {
    throw failure('sessions-ledger-invalid', 'session ledger.workspaces must be an object')
  }
  const workspaces = {}
  for (const [workspace, bucket] of Object.entries(source.workspaces)) {
    if (bucket === null || typeof bucket !== 'object' || !Array.isArray(bucket.sessions)) {
      throw failure('sessions-ledger-invalid', `workspace ${workspace} must have a sessions array`)
    }
    const sessions = []
    for (const raw of bucket.sessions) {
      if (raw === null || typeof raw !== 'object' || typeof raw.id !== 'string' || raw.id.length === 0) {
        throw failure('sessions-ledger-invalid', `workspace ${workspace} has an invalid session`)
      }
      sessions.push({
        id: raw.id,
        agent: typeof raw.agent === 'string' ? raw.agent : 'unknown',
        title: typeof raw.title === 'string' ? raw.title : '',
        taskId: typeof raw.taskId === 'string' ? raw.taskId : null,
        designRef: typeof raw.designRef === 'string' ? raw.designRef : null,
        state: raw.state === 'archived' ? 'archived' : 'active',
        lastSummary: typeof raw.lastSummary === 'string' ? clampSummary(raw.lastSummary) : '',
        lastActive: typeof raw.lastActive === 'string' ? raw.lastActive : null,
      })
    }
    workspaces[workspace] = { sessions }
  }
  return { version: SESSIONS_VERSION, workspaces }
}

/**
 * Create the ledger.
 * @param {{
 *   root: string,
 *   sessions?: () => Record<string, any> | undefined,
 *   sessionTitle?: () => Record<string, any> | undefined,
 *   now?: () => string,
 *   logger?: Record<string, any>,
 *   debounceMs?: number,
 * }} options - wiring.
 * @returns {Record<string, any>} ledger.
 */
export function createResidentSessionLedger(options) {
  const root = path.resolve(options.root)
  const file = path.join(root, 'sessions.json')
  const sessions = options.sessions ?? (() => undefined)
  const sessionTitle = options.sessionTitle ?? (() => undefined)
  const now = options.now ?? (() => new Date().toISOString())
  const logger = options.logger ?? {}
  const debounceMs = Number.isInteger(options.debounceMs) ? options.debounceMs : 350
  let ledger = { version: SESSIONS_VERSION, workspaces: {} }
  let timer = null
  let queue = Promise.resolve()
  let unsubscribe = null
  let loaded = false
  let disposed = false

  /** Load or initialize the ledger file. */
  async function open() {
    if (loaded) return
    await mkdir(root, { recursive: true })
    try {
      ledger = parseSessionLedger(await readJsonOrNull(file))
    } catch (error) {
      logger.warn?.('resident: cannot read session ledger: %s', error?.message ?? String(error))
      ledger = { version: SESSIONS_VERSION, workspaces: {} }
    }
    loaded = true
  }

  /**
   * Persist the current ledger atomically.
   * @returns {Promise<void>} resolves once written.
   */
  async function flush() {
    if (!loaded) return
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    const run = queue.then(async () => {
      await mkdir(root, { recursive: true })
      await writeJson(file, ledger)
    })
    queue = run.then(
      () => undefined,
      (error) => { logger.warn?.('resident: cannot write session ledger: %s', error?.message ?? String(error)) },
    )
    return run
  }

  /**
   * Read a title without failing the observer.
   * @param {Record<string, any>} session - host session.
   * @returns {string} title.
   */
  function titleOf(session) {
    try {
      const snapshot = sessionTitle()?.get?.(session)
      if (typeof snapshot === 'string') return snapshot
      if (snapshot !== null && typeof snapshot === 'object' && typeof snapshot.title === 'string') {
        return snapshot.title
      }
    } catch (error) {
      logger.warn?.('resident: cannot read session title: %s', error?.message ?? String(error))
    }
    return typeof session?.title === 'string' ? session.title : ''
  }

  /**
   * Read a persona-ish agent name from a session projection, if stable.
   * @param {Record<string, any>} session - host session.
   * @returns {string} agent name or unknown.
   */
  function agentOf(session) {
    const projection = session?.projectionValues ?? {}
    const value = projection.agent ?? projection.agentName ?? projection.persona
    return typeof value === 'string' && value.length > 0 ? value.toLowerCase() : 'unknown'
  }

  /**
   * Insert or update one session in its workspace bucket.
   * @param {Record<string, any>} session - host session.
   * @param {string} workspace - canonical workspace.
   * @returns {Record<string, any> | null} entry.
   */
  function ensure(session, workspace) {
    if (workspace.length === 0) return null
    const bucket = ledger.workspaces[workspace] ?? { sessions: [] }
    let item = bucket.sessions.find((sessionEntry) => sessionEntry.id === session.id)
    if (item === undefined) {
      item = entry(session.id, agentOf(session), titleOf(session), now())
      bucket.sessions.push(item)
    } else {
      item.title = titleOf(session) || item.title
      if (item.agent === 'unknown') item.agent = agentOf(session)
    }
    ledger.workspaces[workspace] = bucket
    return item
  }

  /**
   * Record one session event as a short summary.
   * @param {Record<string, any>} session - host session.
   * @param {Record<string, any>} event - session event.
   * @returns {boolean} whether the event was used.
   */
  function recordEvent(session, event) {
    if (disposed) return false
    if (typeof session?.id !== 'string' || session.id.length === 0) return false
    const workspace = canonicalWorkspace(session?.header?.cwd ?? session?.cwd)
    if (workspace.length === 0) return false
    const item = ensure(session, workspace)
    if (item === null) return false
    const at = Number.isFinite(event?.time) ? new Date(event.time).toISOString() : now()
    if (event?.type === 'user/message') {
      const text = clampSummary(messageSummary(event?.data))
      if (text.length > 0) item.lastSummary = text
      item.lastActive = at
    } else if (event?.type === 'assistant/message') {
      const text = clampSummary(messageSummary(event?.data?.message))
      if (text.length > 0) item.lastSummary = text
      item.lastActive = at
    } else if (event?.type === 'turn/end') {
      item.lastActive = at
    } else {
      return false
    }
    if (timer === null) timer = setTimeout(() => { void flush() }, debounceMs)
    return true
  }

  /**
   * Register live sessions that have never emitted an event.
   * @returns {Promise<void>} resolves once scanned.
   */
  async function register() {
    const registry = sessions()
    if (registry === undefined || typeof registry.list !== 'function') return
    let list
    try {
      list = registry.list()
    } catch (error) {
      logger.warn?.('resident: cannot list sessions: %s', error?.message ?? String(error))
      return
    }
    const items = Array.isArray(list) ? list : (Array.isArray(list?.items) ? list.items : [])
    let touched = false
    for (const session of items) {
      const workspace = canonicalWorkspace(session?.header?.cwd ?? session?.cwd)
      if (workspace.length === 0) continue
      const before = ledger.workspaces[workspace]?.sessions?.some((item) => item.id === session.id) ?? false
      ensure(session, workspace)
      if (!before) touched = true
    }
    if (touched) await flush()
  }

  /**
   * Subscribe to host session events and register current sessions.
   * @param {Record<string, any>} ctx - plugin context.
   * @returns {void}
   */
  async function start(ctx) {
    disposed = false
    await open()
    if (disposed) return
    if (typeof ctx?.on === 'function') {
      const dispose = ctx.on('session/event', (session, event) => { recordEvent(session, event) })
      unsubscribe = typeof dispose === 'function' ? dispose : null
    }
    await register()
  }

  /** Stop listening and flush pending changes. */
  function stop() {
    disposed = true
    if (timer !== null) clearTimeout(timer)
    timer = null
    if (unsubscribe !== null) unsubscribe()
    unsubscribe = null
    if (loaded) void flush()
  }

  /**
   * Insert or update one entry by session id.
   * @param {Record<string, any>} input - workspace and entry fields.
   * @returns {Promise<Record<string, any>>} stored copy.
   */
  async function upsert(input) {
    if (!loaded) await open()
    const workspace = canonicalWorkspace(input?.workspace)
    if (workspace.length === 0) throw failure('sessions-ledger-invalid', 'workspace is required')
    const id = typeof input?.id === 'string' ? input.id : ''
    if (id.length === 0) throw failure('sessions-ledger-invalid', 'session id is required')
    const bucket = ledger.workspaces[workspace] ?? { sessions: [] }
    let item = bucket.sessions.find((sessionEntry) => sessionEntry.id === id)
    if (item === undefined) {
      item = entry(id, 'unknown', '', now())
      bucket.sessions.push(item)
    }
    for (const field of ['agent', 'title', 'taskId', 'designRef', 'state', 'lastSummary', 'lastActive']) {
      if (input[field] !== undefined) item[field] = input[field]
    }
    item.lastSummary = clampSummary(item.lastSummary)
    ledger.workspaces[workspace] = bucket
    await flush()
    return { ...item }
  }

  /**
   * Query entries across workspaces.
   * @param {{workspace?: string, agent?: string, taskId?: string, designRef?: string, state?: string}} [filter] - filter.
   * @returns {Array<Record<string, any>>} copies.
   */
  function query(filter = {}) {
    const workspace = filter.workspace === undefined ? null : canonicalWorkspace(filter.workspace)
    const out = []
    for (const [key, bucket] of Object.entries(ledger.workspaces)) {
      if (workspace !== null && key !== workspace) continue
      for (const item of bucket.sessions) {
        if (filter.agent !== undefined && item.agent !== filter.agent) continue
        if (filter.taskId !== undefined && item.taskId !== filter.taskId) continue
        if (filter.designRef !== undefined && item.designRef !== filter.designRef) continue
        if (filter.state !== undefined && item.state !== filter.state) continue
        out.push({ ...item, workspace: key })
      }
    }
    return out
  }

  return {
    open,
    flush,
    register,
    recordEvent,
    start,
    stop,
    upsert,
    query,
    list: () => ledger,
    file,
  }
}

function failure(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

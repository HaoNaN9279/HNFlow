/**
 * Keep a small, bounded view of task sessions in the resident ledger.
 *
 * The sidebar must show what a worker is doing from any conversation, but the
 * ledger must not become a transcript copy. This observer watches only the
 * sessions already referenced by a task, keeps the last user/assistant text
 * (clamped), and derives turn state from `session/event`. Everything else is
 * ignored.
 */

const TEXT_LIMIT = 500
const DEBOUNCE_MS = 350

/**
 * Pull text blocks out of a host message.
 * @param {unknown} message - user or assistant message.
 * @returns {string} plain text, possibly empty.
 */
export function messageText(message) {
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
 * Clamp a summary to the card budget.
 * @param {unknown} value - text.
 * @returns {string} at most `TEXT_LIMIT` characters.
 */
function clampText(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text.length > TEXT_LIMIT ? text.slice(0, TEXT_LIMIT) : text
}

/**
 * Create the observer.
 * @param {{
 *   store: Record<string, any>,
 *   sessions?: () => Record<string, any> | undefined,
 *   sessionTitle?: () => Record<string, any> | undefined,
 *   now?: () => string,
 *   logger?: Record<string, any>,
 *   debounceMs?: number,
 * }} options - wiring.
 * @returns {Record<string, any>} observer.
 */
export function createResidentObserver(options) {
  const store = options.store
  const sessions = options.sessions ?? (() => undefined)
  const sessionTitle = options.sessionTitle ?? (() => undefined)
  const now = options.now ?? (() => new Date().toISOString())
  const logger = options.logger ?? {}
  const debounceMs = Number.isInteger(options.debounceMs) ? options.debounceMs : DEBOUNCE_MS
  /** @type {Map<string, Record<string, any>>} */
  const pending = new Map()
  /** @type {Map<string, string>} */
  const titles = new Map()
  /** @type {ReturnType<typeof setTimeout> | null} */
  let timer = null
  /** @type {Promise<unknown>} */
  let queue = Promise.resolve()
  /** @type {(() => void) | null} */
  let unsubscribe = null
  let disposed = false

  /**
   * Merge one event into a session's pending patch.
   *
   * The patch is an increment: it never carries defaults for fields the event
   * did not touch. Writing a full snapshot here would let a turn/end event
   * erase the last message, or a message event erase the running phase.
   * @param {Record<string, any>} patch - session patch.
   * @param {{type?: string, data?: Record<string, any>, time?: number}} event - session event.
   * @returns {boolean} whether the event was recognised.
   */
  function apply(patch, event) {
    const at = Number.isFinite(event?.time) ? new Date(event.time).toISOString() : now()
    if (event?.type === 'user/message') {
      const text = clampText(messageText(event.data))
      if (text.length > 0) patch.chat.lastUser = text
      patch.chat.lastEventType = 'user/message'
      patch.chat.updatedAt = at
      return true
    }
    if (event?.type === 'assistant/message') {
      const text = clampText(messageText(event.data?.message))
      if (text.length > 0) patch.chat.lastAssistant = text
      patch.chat.lastEventType = 'assistant/message'
      patch.chat.updatedAt = at
      return true
    }
    if (event?.type === 'turn/start') {
      patch.progress.phase = 'running'
      patch.progress.running = true
      patch.progress.turn = Number.isInteger(event.data?.turn) ? event.data.turn : null
      patch.progress.lastEventAt = at
      patch.worker.running = true
      return true
    }
    if (event?.type === 'turn/end') {
      patch.progress.phase = event?.data?.reason?.kind === 'error' ? 'error' : 'idle'
      patch.progress.running = false
      if (Number.isInteger(event.data?.turn)) patch.progress.turn = event.data.turn
      patch.progress.lastEventAt = at
      patch.worker.running = false
      return true
    }
    if (event?.type === 'approval/asked') {
      patch.progress.phase = 'waiting-approval'
      patch.progress.lastEventAt = at
      return true
    }
    if (event?.type === 'approval/decided') {
      patch.progress.phase = 'running'
      patch.progress.lastEventAt = at
      return true
    }
    return false
  }

  /**
   * Sparse patch for one session; only touched keys are written.
   * @returns {Record<string, any>} patch.
   */
  function emptyPatch() {
    return { chat: {}, progress: {}, worker: {} }
  }

  /**
   * Whether a patch carries anything worth persisting.
   * @param {Record<string, any>} patch - sparse patch.
   * @returns {boolean} true when a sub-object has a key.
   */
  function hasPatch(patch) {
    return Object.keys(patch.chat).length > 0
      || Object.keys(patch.progress).length > 0
      || Object.keys(patch.worker).length > 0
  }

  /**
   * Whether a patch carries chat only.
   * @param {Record<string, any>} patch - sparse patch.
   * @returns {boolean} true when chat has a key.
   */
  function hasChat(patch) {
    return Object.keys(patch.chat).length > 0
  }

  /**
   * Read the worker session id from either the P0 string or P1 object shape.
   * @param {Record<string, any>} task - ledger task.
   * @returns {string} session id or ''.
   */
  function workerSessionId(task) {
    if (typeof task?.worker === 'string') return task.worker
    return typeof task?.worker?.sessionId === 'string' ? task.worker.sessionId : ''
  }

  /**
   * Tasks that no longer need live telemetry.
   * @param {Record<string, any>} task - ledger task.
   * @returns {boolean} true when the card is settled.
   */
  function settled(task) {
    return task?.status === 'blocked' || task?.status === 'done'
      || task?.status === 'failed' || task?.status === 'cancelled'
  }

  /**
   * Read a session title without letting a missing host service fail the observer.
   * @param {Record<string, any>} session - host Session.
   * @returns {string} clamped title or ''.
   */
  function sessionsTitle(session) {
    try {
      const service = sessionTitle()
      const title = service?.get?.(session)
      return typeof title === 'string' ? clampText(title) : ''
    } catch (error) {
      logger.warn?.('resident: cannot read session title: %s', error?.message ?? String(error))
      return ''
    }
  }

  /**
   * Record one event for a live session. Unknown sessions are ignored.
   * @param {Record<string, any>} session - host Session.
   * @param {Record<string, any>} event - host event.
   * @returns {void}
   */
  function handle(session, event) {
    if (disposed) return
    const id = typeof session?.id === 'string' ? session.id : ''
    const type = event?.type
    if (id.length === 0) return
    if (type !== 'user/message' && type !== 'assistant/message' && type !== 'turn/start'
      && type !== 'turn/end' && type !== 'approval/asked' && type !== 'approval/decided') return
    if (!titles.has(id)) {
      const title = sessionsTitle(session)
      if (title.length > 0) titles.set(id, title)
    }
    const patch = pending.get(id) ?? emptyPatch()
    apply(patch, event)
    pending.set(id, patch)
    if (timer === null) timer = setTimeout(() => { void flush() }, debounceMs)
  }

  /**
   * Write pending patches into the tasks that reference those sessions.
   * @returns {Promise<void>} resolves once written.
   */
  function flush() {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    const batch = new Map(pending)
    pending.clear()
    if (batch.size === 0) return Promise.resolve()
    const run = queue.then(async () => {
      const tasks = await store.listTasks()
      /** @type {Map<string, Record<string, any>>} */
      const workerBySession = new Map()
      /** @type {Map<string, Record<string, any>>} */
      const residentBySession = new Map()
      for (const task of tasks) {
        if (settled(task)) continue
        const worker = workerSessionId(task)
        const resident = typeof task?.residentSessionId === 'string' ? task.residentSessionId : ''
        if (worker.length > 0 && !workerBySession.has(worker)) workerBySession.set(worker, task)
        if (resident.length > 0 && !residentBySession.has(resident)) residentBySession.set(resident, task)
      }
      for (const [sessionId, patch] of batch) {
        const workerTask = workerBySession.get(sessionId)
        if (workerTask !== undefined) {
          const next = { chat: patch.chat, progress: patch.progress, worker: { ...patch.worker } }
          const title = titles.get(sessionId)
          if (typeof title === 'string' && title.length > 0) next.worker.title = title
          titles.delete(sessionId)
          if (!hasPatch(next)) continue
          try {
            await store.updateTelemetry(workerTask.id, next)
          } catch (error) {
            logger.warn?.('resident: cannot record session telemetry for %s: %s', workerTask.id, error?.message ?? String(error))
          }
          continue
        }
        const residentTask = residentBySession.get(sessionId)
        titles.delete(sessionId)
        if (residentTask === undefined || !hasChat(patch)) continue
        try {
          await store.updateTelemetry(residentTask.id, { chat: patch.chat })
        } catch (error) {
          logger.warn?.('resident: cannot record session telemetry for %s: %s', residentTask.id, error?.message ?? String(error))
        }
      }
    })
    queue = run.then(
      () => undefined,
      (error) => { logger.warn?.('resident: telemetry flush failed: %s', error?.message ?? String(error)) },
    )
    return run
  }

  /**
   * Backfill the latest events for tasks whose sessions are live.
   * @returns {Promise<void>} resolves once written.
   */
  async function backfill() {
    const registry = sessions()
    if (registry === undefined || typeof registry.get !== 'function') return
    const tasks = await store.listTasks()
    for (const task of tasks) {
      if (settled(task)) continue
      const worker = workerSessionId(task)
      const resident = typeof task?.residentSessionId === 'string' ? task.residentSessionId : ''
      if (worker.length > 0) {
        const session = registry.get(worker)
        if (session !== undefined && typeof session.ownEvents === 'function') {
          const events = session.ownEvents()
          if (Array.isArray(events) && events.length > 0) {
            const patch = emptyPatch()
            let touched = false
            for (const event of events) {
              if (apply(patch, event)) touched = true
            }
            if (touched) {
              const title = sessionsTitle(session)
              if (title.length > 0) patch.worker.title = title
              try {
                await store.updateTelemetry(task.id, patch)
              } catch (error) {
                if (error?.code !== 'task-settled') {
                  logger.warn?.('resident: cannot backfill telemetry for %s: %s', task.id, error?.message ?? String(error))
                }
              }
            }
          }
        }
      }
      if (resident.length === 0 || resident === worker) continue
      const session = registry.get(resident)
      if (session === undefined || typeof session.ownEvents !== 'function') continue
      const events = session.ownEvents()
      if (!Array.isArray(events) || events.length === 0) continue
      const patch = emptyPatch()
      let touched = false
      for (const event of events) {
        if (apply(patch, event)) touched = true
      }
      if (touched && hasChat(patch)) {
        try {
          await store.updateTelemetry(task.id, { chat: patch.chat })
        } catch (error) {
          if (error?.code !== 'task-settled') {
            logger.warn?.('resident: cannot backfill telemetry for %s: %s', task.id, error?.message ?? String(error))
          }
        }
      }
    }
  }

  /**
   * Subscribe to host session events.
   * @param {Record<string, any>} ctx - plugin context with `on`.
   * @returns {() => void} dispose.
   */
  function start(ctx) {
    disposed = false
    if (typeof ctx?.on === 'function') {
      const dispose = ctx.on('session/event', handle)
      unsubscribe = typeof dispose === 'function' ? dispose : null
    }
    void backfill().catch((error) => {
      logger.warn?.('resident: telemetry backfill failed: %s', error?.message ?? String(error))
    })
  }

  /** Stop listening and drop any pending debounce. */
  function stop() {
    disposed = true
    if (timer !== null) clearTimeout(timer)
    timer = null
    pending.clear()
    if (unsubscribe !== null) unsubscribe()
    unsubscribe = null
  }

  return { start, stop, handle, flush, backfill }
}

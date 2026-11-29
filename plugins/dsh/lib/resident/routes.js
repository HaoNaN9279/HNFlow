/**
 * Fetch routes for the resident task page.
 *
 * Exact paths with query parameters, matching the rest of the plugin: the
 * host's fetch registry registers exact paths, so `:id` segments cannot be
 * routed here.
 */

/** Route paths registered on the Connection fetch registry. */
export const RESIDENT_ROUTES = Object.freeze({
  tasks: '/api/resident/tasks',
  task: '/api/resident/task',
  reply: '/api/resident/reply',
  config: '/api/resident/config',
  session: '/api/resident/session',
  threads: '/api/resident/threads',
  thread: '/api/resident/thread',
  threadHandoff: '/api/resident/thread/handoff',
  threadRoute: '/api/resident/thread/route',
})

/**
 * Build the resident route list.
 * @param {{service: Record<string, any>}} options - wiring.
 * @returns {Record<string, any>[]} route definitions.
 */
export function createResidentRoutes(options) {
  const { service } = options

  const tasksRoute = {
    path: RESIDENT_ROUTES.tasks,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async () => {
      try {
        return json({ ok: true, tasks: await service.listTasks() })
      } catch (error) {
        return failure(error)
      }
    },
  }

  const taskRoute = {
    path: RESIDENT_ROUTES.task,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        const id = (new URL(request.url).searchParams.get('id') ?? '').trim()
        if (id.trim().length === 0) return json({ ok: false, code: 'field-required', message: 'id is required' }, 400)
        const task = await service.getTask(id)
        if (task === null) return json({ ok: false, code: 'task-missing', message: `no resident task ${id}` }, 404)
        return json({ ok: true, task })
      } catch (error) {
        return failure(error)
      }
    },
  }

  const replyRoute = {
    path: RESIDENT_ROUTES.reply,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        const body = await request.json().catch(() => {
          throw coded('invalid-json', 'the request body is not JSON')
        })
        const id = required(body, 'taskId')
        const text = required(body, 'text')
        const sessionId = optional(body, 'sessionId')
        const result = await service.reply(id, text, { sessionId })
        return json({ ok: true, task: result.task, woke: result.woke, wakeReason: result.wakeReason })
      } catch (error) {
        return failure(error)
      }
    },
  }

  const configRoute = {
    path: RESIDENT_ROUTES.config,
    methods: ['GET', 'PUT'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        if (request.method === 'GET') return json({ ok: true, config: await service.readSettings() })
        const body = await request.json().catch(() => {
          throw coded('invalid-json', 'the request body is not JSON')
        })
        return json({ ok: true, config: await service.saveSettings(body) })
      } catch (error) {
        return failure(error)
      }
    },
  }

  const sessionRoute = {
    path: RESIDENT_ROUTES.session,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        const body = await request.json().catch(() => {
          throw coded('invalid-json', 'the request body is not JSON')
        })
        const sessionId = optional(body, 'sessionId')
        const forceNew = body?.forceNew === true
        const result = await service.bootstrapSession({ sessionId, forceNew })
        return json({ ok: true, ...result })
      } catch (error) {
        return failure(error)
      }
    },
  }

  const threadsRoute = {
    path: RESIDENT_ROUTES.threads,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async () => {
      try {
        return json({ ok: true, threads: await service.threads.listThreads() })
      } catch (error) {
        return failure(error)
      }
    },
  }

  const threadRoute = {
    path: RESIDENT_ROUTES.thread,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        const id = (new URL(request.url).searchParams.get('id') ?? '').trim()
        if (id.length === 0) return json({ ok: false, code: 'field-required', message: 'id is required' }, 400)
        return json({ ok: true, thread: await service.threads.getThread(id) })
      } catch (error) {
        return failure(error)
      }
    },
  }

  const handoffRoute = {
    path: RESIDENT_ROUTES.threadHandoff,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        const body = await request.json().catch(() => {
          throw coded('invalid-json', 'the request body is not JSON')
        })
        const thread = await service.threads.recordHandoff(required(body, 'threadId'), body)
        return json({ ok: true, thread })
      } catch (error) {
        return failure(error)
      }
    },
  }

  const routeThreadRoute = {
    path: RESIDENT_ROUTES.threadRoute,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        const body = await request.json().catch(() => {
          throw coded('invalid-json', 'the request body is not JSON')
        })
        const thread = await service.threads.route(required(body, 'threadId'), {
          toAgent: required(body, 'toAgent'),
          sessionId: optional(body, 'sessionId'),
          trigger: required(body, 'trigger'),
          phase: optional(body, 'phase'),
          note: optional(body, 'note'),
        })
        return json({ ok: true, thread })
      } catch (error) {
        return failure(error)
      }
    },
  }

  return [
    tasksRoute,
    taskRoute,
    replyRoute,
    configRoute,
    sessionRoute,
    threadsRoute,
    threadRoute,
    handoffRoute,
    routeThreadRoute,
  ]
}

/**
 * Require a non-empty string field.
 * @param {Record<string, any>} body - request body.
 * @param {string} name - field name.
 * @returns {string} value.
 */
function required(body, name) {
  const value = body?.[name]
  if (typeof value !== 'string' || value.trim().length === 0) throw coded('field-required', `${name} is required`)
  return value.trim()
}

/**
 * Read an optional trimmed string field.
 * @param {Record<string, any>} body - request body.
 * @param {string} name - field name.
 * @returns {string | undefined} value.
 */
function optional(body, name) {
  const value = body?.[name]
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') throw coded('field-required', `${name} must be a string`)
  const trimmed = value.trim()
  return trimmed.length === 0 ? undefined : trimmed
}

/**
 * JSON response with no caching.
 * @param {unknown} value - body.
 * @param {number} [status] - status code.
 * @returns {Response} response.
 */
function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/**
 * Translate a service failure into a JSON response.
 * @param {unknown} error - thrown value.
 * @returns {Response} response.
 */
function failure(error) {
  const code = /** @type {any} */ (error)?.code
  const badRequest = typeof code === 'string' && [
    'invalid-json',
    'field-required',
    'status-invalid',
    'brief-too-long',
    'settings-invalid',
    'memory-dir-invalid',
    'memory-dir-not-writable',
    'repo-opt-in-required',
    'workspace-dir-invalid',
    'workspace-dir-not-writable',
    'cwd-invalid',
    'cwd-missing',
    'cwd-not-system',
    'brief-missing',
    'preset-invalid',
    'preset-not-allowed',
    'phase-invalid',
    'mode-invalid',
    'trigger-invalid',
    'agent-background',
    'agent-invalid',
    'scope-invalid',
    'preset-invalid',
    'thread-ledger-invalid',
  ].includes(code)
  const notFound = typeof code === 'string' && code.endsWith('-missing')
  const conflict = typeof code === 'string' && [
    'handoff-required',
    'handoff-stale',
    'handoff-target-mismatch',
    'route-required',
    'too-many-running',
    'task-not-dispatchable',
    'task-not-cancellable',
  ].includes(code)
  const unavailable = typeof code === 'string' && (
    code.endsWith('-unavailable') ||
    code === 'workspace-pin-failed' ||
    code === 'workspace-attach-failed' ||
    code === 'workspace-create-failed' ||
    code === 'workspace-acl'
  )
  const status = badRequest ? 400 : notFound ? 404 : conflict ? 409 : unavailable ? 503 : 500
  return json(
    {
      ok: false,
      code: typeof code === 'string' ? code : 'internal',
      message: String(error?.message ?? error),
    },
    status,
  )
}

/**
 * Build a coded error.
 * @param {string} code - stable code.
 * @param {string} message - human message.
 * @returns {Error} error.
 */
function coded(code, message) {
  return Object.assign(new Error(message), { code })
}

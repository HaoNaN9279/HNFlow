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
  epochs: '/api/resident/epochs',
  epoch: '/api/resident/epoch',
  archive: '/api/resident/archive',
  segment: '/api/resident/segment',
  session: '/api/resident/session',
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

  const epochsRoute = {
    path: RESIDENT_ROUTES.epochs,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        const limit = integerParam(new URL(request.url).searchParams, 'limit')
        return json({ ok: true, epochs: await service.listEpochs(limit) })
      } catch (error) {
        return failure(error)
      }
    },
  }

  const epochRoute = {
    path: RESIDENT_ROUTES.epoch,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        const params = new URL(request.url).searchParams
        const raw = params.get('id')
        if (raw === null || !/^\d+$/u.test(raw.trim()) || Number(raw) <= 0) {
          return json({ ok: false, code: 'field-required', message: 'id must be a positive integer' }, 400)
        }
        const id = Number(raw)
        if (!Number.isSafeInteger(id)) return json({ ok: false, code: 'field-required', message: 'id must be a positive integer' }, 400)
        const offset = integerParam(params, 'offset', { allowZero: true })
        const limit = integerParam(params, 'limit')
        return json({ ok: true, epoch: await service.readEpoch(id, { offset, limit }) })
      } catch (error) {
        return failure(error)
      }
    },
  }

  const archiveRoute = {
    path: RESIDENT_ROUTES.archive,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        const body = await request.json().catch(() => {
          throw coded('invalid-json', 'the request body is not JSON')
        })
        const sessionId = required(body, 'sessionId')
        return json({ ok: true, epoch: await service.archive(sessionId) })
      } catch (error) {
        return failure(error)
      }
    },
  }

  const segmentRoute = {
    path: RESIDENT_ROUTES.segment,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async (request) => {
      try {
        const body = await request.json().catch(() => {
          throw coded('invalid-json', 'the request body is not JSON')
        })
        const sessionId = required(body, 'sessionId')
        const cwd = optional(body, 'cwd')
        const result = await service.createSegment({ sessionId, cwd })
        return json({ ok: true, epoch: result.epoch, sessionId: result.sessionId, seeded: result.seeded })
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
        const cwd = optional(body, 'cwd')
        const result = await service.bootstrapSession({ sessionId, cwd })
        return json({ ok: true, ...result })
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
    epochsRoute,
    epochRoute,
    archiveRoute,
    segmentRoute,
    sessionRoute,
  ]
}

/**
 * Read an optional non-negative integer query parameter.
 * @param {URLSearchParams} params - query.
 * @param {string} name - parameter name.
 * @returns {number | undefined} value.
 */
function integerParam(params, name, options = {}) {
  const raw = params.get(name)
  if (raw === null || raw.trim().length === 0) return undefined
  if (!/^\d+$/u.test(raw.trim())) throw coded('field-required', `${name} must be a non-negative integer`)
  const value = Number(raw)
  const minimum = options.allowZero === true ? 0 : 1
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw coded('field-required', `${name} must be a ${minimum === 0 ? 'non-negative' : 'positive'} integer`)
  }
  return value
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
    'epoch-invalid',
    'session-empty',
    'cwd-missing',
    'cwd-invalid',
  ].includes(code)
  const notFound = code === 'session-not-found' || (typeof code === 'string' && code.endsWith('-missing'))
  const unavailable = typeof code === 'string' && code.endsWith('-unavailable')
  const status = badRequest ? 400 : notFound ? 404 : unavailable ? 503 : 500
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

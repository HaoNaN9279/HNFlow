/**
 * The `resident_task` tool: the resident agent's only write surface on its task
 * ledger.
 *
 * It creates and updates RT records, appends events and dispatches/cancels the
 * working session. It never answers an approval or decides a gate — those stay
 * with the human. The UI reads the same ledger through `/api/resident/tasks`.
 */

import { defineTool } from '../tool-schema.js'

/** Actions the tool accepts. */
export const RESIDENT_ACTIONS = Object.freeze(['list', 'get', 'create', 'update', 'event', 'mark_read', 'dispatch', 'cancel'])

/** Statuses accepted by `update`. */
const STATUSES = Object.freeze(['queued', 'running', 'waiting', 'blocked', 'done', 'failed', 'cancelled'])

/**
 * Render one task as a compact line.
 * @param {Record<string, any>} task - ledger task.
 * @returns {string} model-facing line.
 */
export function formatResidentTask(task) {
  const flags = []
  if (task.unread === true) flags.push('unread')
  if (task.pendingApproval === true) flags.push('approval')
  const workerId = workerSessionId(task)
  const worker = workerId !== '' ? ` worker=${workerId}` : ''
  const report = typeof task.report === 'string' && task.report.length > 0 ? ` report=${task.report.split('\n')[0]}` : ''
  return `${task.id} [${task.status}] ${task.title}${worker}${flags.length > 0 ? ` (${flags.join(', ')})` : ''}${report}`
}

/**
 * Build the `resident_task` tool.
 * @param {{service: Record<string, any>, cwdOf: (agent: unknown) => string | null}} options - wiring.
 * @returns {Record<string, any>} tool definition.
 */
export function createResidentTool(options) {
  const { service, cwdOf } = options

  /**
   * Dispatch one action.
   * @param {Record<string, any>} args - validated arguments.
   * @param {{agent?: unknown}} exec - execution context.
   * @returns {Promise<string>} model-facing text.
   */
  const execute = async (args, exec) => {
    try {
      switch (args.action) {
        case 'list': {
          const tasks = await service.listTasks()
          if (tasks.length === 0) return 'The resident ledger has no tasks yet.'
          return tasks.slice(0, 50).map(formatResidentTask).join('\n')
        }
        case 'get': {
          const task = await service.getTask(requireTaskId(args))
          if (task === null || task === undefined) {
            throw Object.assign(new Error(`no resident task ${String(args.task_id)}`), { code: 'task-missing' })
          }
          return formatTaskDetail(task)
        }
        case 'create': {
          const title = required(args, 'title')
          const brief = optional(args, 'brief')
          const presetArg = optional(args, 'preset')
          const preset = presetArg ?? 'hnflow'
          const presetSource = presetArg === undefined ? 'default' : 'user'
          const scope = optional(args, 'scope') ?? 'system'
          const agent = optional(args, 'agent') ?? 'athena'
          const cwd = optional(args, 'cwd') ?? ''
          const task = await service.createTask({ title, brief, preset, presetSource, scope, agent, cwd })
          return `created ${formatResidentTask(task)}`
        }
        case 'update': {
          const id = requireTaskId(args)
          const patch = {}
          if (typeof args.status === 'string') {
            if (!STATUSES.includes(args.status)) throw Object.assign(new Error(`status must be one of ${STATUSES.join(', ')}`), { code: 'status-invalid' })
            patch.status = args.status
          }
          for (const field of ['report', 'worker', 'unread']) {
            if (args[field] !== undefined) patch[field] = args[field]
          }
          if (args.pendingApproval !== undefined) patch.pendingApproval = args.pendingApproval === true
          if (Object.keys(patch).length === 0) throw Object.assign(new Error('update needs at least one of status/report/worker/pendingApproval/unread'), { code: 'field-required' })
          const task = await service.updateTask(id, patch)
          return `updated ${formatResidentTask(task)}`
        }
        case 'event': {
          const id = requireTaskId(args)
          const message = required(args, 'message')
          const task = await service.recordEvent(id, { kind: optional(args, 'kind') ?? 'note', text: message, unread: args.unread !== false })
          return `recorded ${formatResidentTask(task)}`
        }
        case 'mark_read': {
          const task = await service.markRead(requireTaskId(args))
          return `read ${formatResidentTask(task)}`
        }
        case 'dispatch': {
          const id = requireTaskId(args)
          const sessionId = sessionIdOf(exec?.agent)
          const cwd = optional(args, 'cwd') ?? cwdOf(exec?.agent) ?? undefined
          const task = await service.dispatch(id, { parent: exec?.agent, sessionId, cwd })
          return `dispatched ${formatResidentTask(task)}`
        }
        case 'cancel': {
          const task = await service.cancel(requireTaskId(args))
          return `cancelled ${formatResidentTask(task)}`
        }
        default:
          return `error invalid-action: expected one of ${RESIDENT_ACTIONS.join(', ')}`
      }
    } catch (error) {
      return `error ${error?.code ?? 'internal'}: ${error?.message ?? String(error)}`
    }
  }

  return defineTool({
    name: 'resident_task',
    description:
      'Read and write the resident task ledger. `create` opens an RT record with title/brief/scope/preset/agent/cwd; `update` changes status/report/worker/pendingApproval/unread; `event` appends a note; `mark_read` clears the unread flag; `dispatch` starts the worker session; `cancel` stops it; `list`/`get` read. This tool never answers an approval or decides a gate — those stay with the human.',
    parameters: {
      action: { type: 'string', required: true, enum: RESIDENT_ACTIONS, description: 'Operation to perform.' },
      task_id: { type: 'string', description: 'RT id; required by get/update/event/mark_read/dispatch/cancel.' },
      title: { type: 'string', description: 'Task title; required by create.' },
      brief: { type: 'string', description: 'Worker brief, ≤2000 characters (create only).' },
      scope: { type: 'string', enum: ['system', 'project'], description: 'Task scope (create only); defaults to system.' },
      preset: { type: 'string', description: 'Worker preset for create; defaults to hnflow. Setting it explicitly records presetSource=user.' },
      agent: { type: 'string', enum: ['athena', 'metis', 'hephaestus'], description: 'Initial worker agent (create only); defaults to athena.' },
      cwd: { type: 'string', description: 'Project cwd (required for project scope); system tasks default to the configured workspace.' },
      status: { type: 'string', enum: [...STATUSES], description: 'New status (update only).' },
      report: { type: 'string', description: 'Worker report, ≤5 lines (update only).' },
      worker: { type: 'string', description: 'Worker session id (update only).' },
      pendingApproval: { type: 'boolean', description: 'Mark/clear the waiting-approval flag (update only).' },
      unread: { type: 'boolean', description: 'Unread flag (update/event only).' },
      kind: { type: 'string', description: 'Event kind (event only); defaults to note.' },
      message: { type: 'string', description: 'Event text (event only).' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    execute,
  })
}

/**
 * Render one task with its recent events.
 * @param {Record<string, any>} task - ledger task.
 * @returns {string} detail text.
 */
function formatTaskDetail(task) {
  const lines = [formatResidentTask(task)]
  if (typeof task.brief === 'string' && task.brief.length > 0) lines.push(`brief: ${task.brief}`)
  lines.push(`cwd: ${task.cwd || '-'}; preset: ${task.preset || '-'}; scope: ${task.scope || 'system'}; agent: ${task.agent || 'athena'}`)
  const events = Array.isArray(task.events) ? task.events.slice(-5) : []
  for (const event of events) lines.push(`- ${event.kind}: ${event.text}`)
  return lines.join('\n')
}

/**
 * Read a worker session id from either the P0 string or the P1 object shape.
 * @param {Record<string, any>} task - ledger task.
 * @returns {string} session id, or ''.
 */
export function workerSessionId(task) {
  if (typeof task?.worker === 'string') return task.worker
  if (typeof task?.worker?.sessionId === 'string') return task.worker.sessionId
  return ''
}

/**
 * Session id of the resident agent.
 * @param {Record<string, any> | undefined} agent - execution agent.
 * @returns {string | undefined} session id.
 */
function sessionIdOf(agent) {
  const value = agent?.session?.id ?? agent?.id ?? agent?.session
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

/**
 * Require the task id.
 * @param {Record<string, any>} args - tool arguments.
 * @returns {string} RT id.
 */
function requireTaskId(args) {
  const id = required(args, 'task_id')
  if (!/^RT-\d{4,}$/u.test(id)) throw Object.assign(new Error('task_id must look like RT-0001'), { code: 'task-missing' })
  return id
}

/**
 * Require a trimmed string argument.
 * @param {Record<string, any>} args - tool arguments.
 * @param {string} name - field name.
 * @returns {string} trimmed value.
 */
function required(args, name) {
  const value = typeof args[name] === 'string' ? args[name].trim() : ''
  if (value.length === 0) throw Object.assign(new Error(`${name} is required`), { code: 'field-required' })
  return value
}

/**
 * Read an optional trimmed string.
 * @param {Record<string, any>} args - tool arguments.
 * @param {string} name - field name.
 * @returns {string | undefined} value.
 */
function optional(args, name) {
  if (args[name] === undefined || args[name] === null) return undefined
  if (typeof args[name] !== 'string') throw Object.assign(new Error(`${name} must be a string`), { code: 'field-required' })
  const value = args[name].trim()
  return value.length === 0 ? undefined : value
}

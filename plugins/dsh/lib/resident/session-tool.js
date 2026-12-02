/**
 * The `resident_session` tool: find, create and reopen main-agent conversations.
 *
 * It never sends a message into the conversation it opens; the human takes over
 * from there. Reuse is a suggestion from the ledger, not an automatic switch.
 */

import { defineTool } from '../tool-schema.js'
import { MAIN_AGENTS } from './main-sessions.js'

export const SESSION_ACTIONS = Object.freeze(['list', 'find', 'create', 'open'])

/**
 * One candidate line.
 * @param {Record<string, any>} item - ledger record.
 * @returns {string} line.
 */
function format(item) {
  const task = item.taskId !== null ? ` task=${item.taskId}` : ''
  const summary = item.lastSummary !== '' ? ` — ${item.lastSummary}` : ''
  return `${item.id} [${item.agent}] ${item.title}${task} (${item.lastActive ?? 'unknown'})${summary}`
}

/**
 * Build the tool.
 * @param {{sessions: Record<string, any>, cwdOf: (agent: unknown) => string | null}} options - wiring.
 * @returns {Record<string, any>} definition.
 */
export function createResidentSessionTool(options) {
  const { sessions, cwdOf } = options

  const execute = async (args, exec) => {
    try {
      const cwd = optional(args, 'cwd') ?? cwdOf(exec?.agent) ?? undefined
      switch (args.action) {
        case 'list': {
          if (cwd === undefined) throw coded('cwd-invalid', 'cwd is unavailable')
          const items = sessions.list(cwd)
          return items.length === 0 ? 'No main-agent sessions in this workspace.' : items.map(format).join('\n')
        }
        case 'find': {
          if (cwd === undefined) throw coded('cwd-invalid', 'cwd is unavailable')
          const items = sessions.find({ agent: required(args, 'agent'), cwd, taskId: optional(args, 'task_id'), designRef: optional(args, 'design_ref') })
          return items.length === 0
            ? 'No reuse candidates; create a new session.'
            : items.map(format).join('\n')
        }
        case 'create': {
          if (cwd === undefined) throw coded('cwd-invalid', 'cwd is unavailable')
          const agent = required(args, 'agent')
          const topic = optional(args, 'topic')
          const title = topic === undefined ? `${capitalize(agent)} · new` : topic
          const item = await sessions.create({
            agent,
            cwd,
            topic: title,
            taskId: optional(args, 'task_id'),
            designRef: optional(args, 'design_ref'),
          })
          return `created ${format(item)}`
        }
        case 'open': {
          const item = await sessions.open(required(args, 'session_id'))
          return `opened ${format(item)}`
        }
        default:
          return `error invalid-action: expected one of ${SESSION_ACTIONS.join(', ')}`
      }
    } catch (error) {
      return `error ${error?.code ?? 'internal'}: ${error?.message ?? String(error)}`
    }
  }

  return defineTool({
    name: 'resident_session',
    description:
      'Find, create or reopen a main-agent conversation (athena/metis/hephaestus). `find` returns up to three reusable candidates; `create` makes a new hnflow session and registers it; `open` reopens a live session from the ledger. It does not send messages or switch the human UI.',
    parameters: {
      action: { type: 'string', required: true, enum: SESSION_ACTIONS, description: 'Operation.' },
      agent: { type: 'string', enum: MAIN_AGENTS, description: 'Main agent; required by find/create.' },
      cwd: { type: 'string', description: 'Workspace path; defaults to the current session cwd.' },
      topic: { type: 'string', description: 'Title/topic for create.' },
      task_id: { type: 'string', description: 'Optional task pointer.' },
      design_ref: { type: 'string', description: 'Optional design path.' },
      session_id: { type: 'string', description: 'Session id for open.' },
    },
    output: { schema: { type: 'string' } },
    execute,
  })
}

function optional(args, name) {
  const value = args[name]
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined
}

function required(args, name) {
  const value = optional(args, name)
  if (value === undefined) throw coded('field-required', `${name} is required`)
  return value
}

function capitalize(value) {
  return value.length > 0 ? `${value[0].toUpperCase()}${value.slice(1)}` : value
}

function coded(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

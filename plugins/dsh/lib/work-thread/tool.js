/**
 * The `resident_thread` tool: create and route Work Threads.
 *
 * Route and handoff are separate actions on purpose. A model cannot silently
 * switch the front Agent; it must write the state transfer first.
 */

import { defineTool } from '../tool-schema.js'

/** Actions. */
export const THREAD_ACTIONS = Object.freeze(['list', 'get', 'create', 'update', 'handoff', 'route', 'agents'])

/** Phases exposed in the schema. */
const PHASES = ['design', 'implement', 'review', 'deliver']

/** Modes exposed in the schema. */
const MODES = ['foreground', 'background', 'gate']

/** Route triggers exposed in the schema. */
const TRIGGERS = ['user', 'phase', 'blocked', 'design', 'gate']

/**
 * One thread as a compact line.
 * @param {Record<string, any>} thread - thread.
 * @returns {string} line.
 */
export function formatThread(thread) {
  const session = typeof thread.activeSessionId === 'string' && thread.activeSessionId.length > 0
    ? ` session=${thread.activeSessionId}`
    : ''
  const task = typeof thread.taskRef === 'string' && thread.taskRef.length > 0 ? ` task=${thread.taskRef}` : ''
  return `${thread.id} [${thread.phase}/${thread.mode}] ${thread.activeAgent}${session}${task} ${thread.goal}`
}

/**
 * Detail block for one thread.
 * @param {Record<string, any>} thread - thread.
 * @returns {string} text.
 */
export function formatThreadDetail(thread) {
  const lines = [
    formatThread(thread),
    `project: ${thread.project || '-'}`,
    `workspace: ${thread.workspace || '-'}`,
    `design: ${thread.designRef || '-'}`,
    `plan: ${thread.planRevision ?? '-'}`,
    `report: ${thread.lastReport || '-'}`,
    `handoff: ${thread.handoff === null || thread.handoff === undefined ? '-' : `${thread.handoff.fromAgent} -> ${thread.handoff.toAgent ?? 'next'}`}`,
  ]
  if (thread.pendingDecision !== null && thread.pendingDecision !== undefined) {
    lines.push(`pending: ${thread.pendingDecision.text}`)
  }
  return lines.join('\n')
}

/**
 * Build the tool.
 * @param {{service: Record<string, any>, cwdOf?: (agent: unknown) => string | null}} options - wiring.
 * @returns {Record<string, any>} tool.
 */
export function createResidentThreadTool(options) {
  const { service } = options

  /**
   * Dispatch one action.
   * @param {Record<string, any>} args - args.
   * @param {{agent?: unknown}} exec - execution context.
   * @returns {Promise<string>} text.
   */
  const execute = async (args, exec) => {
    try {
      switch (args.action) {
        case 'list': {
          const threads = await service.listThreads()
          if (threads.length === 0) return 'No work threads yet.'
          return threads.slice(0, 30).map(formatThread).join('\n')
        }
        case 'get': {
          return formatThreadDetail(await service.getThread(required(args, 'thread_id')))
        }
        case 'create': {
          const thread = await service.createThread({
            goal: required(args, 'goal'),
            project: args.project,
            workspace: args.workspace,
            phase: args.phase,
            mode: args.mode,
            activeAgent: args.active_agent,
            activeSessionId: args.session_id,
            taskRef: args.task_ref,
            designRef: args.design_ref,
            planRevision: args.plan_revision,
          })
          return `created ${formatThread(thread)}`
        }
        case 'update': {
          const thread = await service.updateThread(required(args, 'thread_id'), {
            phase: args.phase,
            mode: args.mode,
            project: args.project,
            workspace: args.workspace,
            taskRef: args.task_ref,
            designRef: args.design_ref,
            planRevision: args.plan_revision,
            pendingDecision: args.pending_decision,
            lastReport: args.last_report,
          })
          return `updated ${formatThread(thread)}`
        }
        case 'handoff': {
          const thread = await service.recordHandoff(required(args, 'thread_id'), {
            toAgent: args.to_agent,
            goal: args.goal,
            state: required(args, 'state'),
            decisions: args.decisions,
            open: args.open,
            artifacts: args.artifacts,
            next: required(args, 'next'),
            verify: required(args, 'verify'),
            frozen: args.frozen,
          })
          return `handoff recorded ${formatThread(thread)}`
        }
        case 'route': {
          const thread = await service.route(required(args, 'thread_id'), {
            toAgent: required(args, 'to_agent'),
            sessionId: args.session_id,
            trigger: required(args, 'trigger'),
            phase: args.phase,
            note: args.note,
          })
          return `routed ${formatThread(thread)}`
        }
        case 'agents':
          return service.listAgents().join(', ')
        default:
          return `error invalid-action: expected one of ${THREAD_ACTIONS.join(', ')}`
      }
    } catch (error) {
      return `error ${error?.code ?? 'internal'}: ${error?.message ?? String(error)}`
    }
  }

  return defineTool({
    name: 'resident_thread',
    description:
      'Create, read and route a Work Thread. A route to another Agent requires a handoff first; unknown or background-only agents cannot become active. Use update for phase/mode/pointers and handoff for the state transfer. This tool does not answer approvals or decide gates.',
    parameters: {
      action: { type: 'string', required: true, enum: THREAD_ACTIONS, description: 'Operation.' },
      thread_id: { type: 'string', description: 'WT id for get/update/handoff/route.' },
      goal: { type: 'string', description: 'Thread goal (create) or handoff goal.' },
      project: { type: 'string', description: 'Project root/name (create/update).' },
      workspace: { type: 'string', description: 'Workspace path (create/update).' },
      phase: { type: 'string', enum: PHASES, description: 'Phase (create/update/route).' },
      mode: { type: 'string', enum: MODES, description: 'Mode (create/update).' },
      active_agent: { type: 'string', description: 'Initial foreground agent; defaults to Athena.' },
      session_id: { type: 'string', description: 'Active session id (create/route).' },
      task_ref: { type: 'string', description: 'Task pointer (create/update).' },
      design_ref: { type: 'string', description: 'Design path + commit (create/update).' },
      plan_revision: { type: 'integer', description: 'Plan revision (create/update).' },
      last_report: { type: 'string', description: 'Last report summary (update).' },
      pending_decision: {
        type: 'object',
        description: 'Structured decision waiting for the user (update): {text, options?}.',
        additionalProperties: true,
      },
      to_agent: { type: 'string', description: 'Target agent (handoff/route).' },
      state: { type: 'string', description: 'Current state (handoff).' },
      decisions: { type: 'string', description: 'Settled decisions (handoff).' },
      open: { type: 'string', description: 'Open questions (handoff).' },
      artifacts: { type: 'string', description: 'Artifacts and commits (handoff).' },
      next: { type: 'string', description: 'Next action (handoff).' },
      verify: { type: 'string', description: 'Verification command (handoff).' },
      frozen: { type: 'string', description: 'Frozen scope (handoff).' },
      trigger: { type: 'string', enum: TRIGGERS, description: 'Route trigger (route).' },
      note: { type: 'string', description: 'Route note (route).' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    execute,
  })
}

/**
 * Read a required string.
 * @param {Record<string, any>} args - args.
 * @param {string} field - key.
 * @returns {string} text.
 */
function required(args, field) {
  const value = typeof args[field] === 'string' ? args[field].trim() : ''
  if (value.length === 0) throw Object.assign(new Error(`${field} is required`), { code: 'field-required' })
  return value
}

/**
 * The `resident_capability` tool: a read-only view of the capability plan for a
 * project.
 *
 * The resident uses it to answer "which groups, agents, flows and model layers
 * does this project have?" before assigning work. It only renders the plan:
 * `ctx.capability` owns resolution, which reads group content but does not
 * activate groups or change project files on the tool's behalf.
 */

import { statSync } from 'node:fs'
import path from 'node:path'

import { defineTool } from '../tool-schema.js'

/** Actions the tool accepts. */
export const CAPABILITY_ACTIONS = Object.freeze(['overview'])

/**
 * Build the `resident_capability` tool.
 * @param {{capability?: () => Record<string, any> | undefined, cwdOf?: (agent: unknown) => string | null, hasStack?: (project: string) => boolean}} options - wiring.
 * @returns {Record<string, any>} tool definition.
 */
export function createResidentCapabilityTool(options = {}) {
  const capabilityOf = typeof options.capability === 'function'
    ? options.capability
    : () => options.capability
  const cwdOf = typeof options.cwdOf === 'function' ? options.cwdOf : () => null
  const hasStack = typeof options.hasStack === 'function' ? options.hasStack : defaultHasStack

  /**
   * Dispatch one action.
   * @param {Record<string, any>} args - validated arguments.
   * @param {{agent?: unknown}} exec - execution context.
   * @returns {Promise<string>} model-facing text.
   */
  const execute = async (args, exec) => {
    try {
      const project = optional(args, 'project') ?? cwdOf(exec?.agent)
      if (typeof project !== 'string' || project.length === 0) {
        throw Object.assign(new Error('this session has no project directory'), { code: 'cwd-unavailable' })
      }
      if (!path.isAbsolute(project)) {
        throw Object.assign(new Error('project must be an absolute path'), { code: 'project-invalid' })
      }
      const absolute = path.resolve(project)
      if (!hasStack(absolute)) {
        throw Object.assign(
          new Error(`${absolute} has no .hnflow/stack.json; run hnflow-stack init there first`),
          { code: 'project-not-initialized' },
        )
      }
      const capability = capabilityOf()
      if (capability === undefined || capability === null || typeof capability.planFor !== 'function') {
        throw Object.assign(new Error('ctx.capability is unavailable; HNFlow is not fully loaded'), { code: 'capability-unavailable' })
      }
      let result
      try {
        result = await capability.planFor(absolute)
      } catch (error) {
        throw Object.assign(new Error(`cannot resolve capability groups: ${String(error?.message ?? error)}`), { code: 'plan-unavailable' })
      }
      if (result === null || result === undefined || typeof result.plan !== 'object' || result.plan === null) {
        const detail = warningText(result?.warnings)
        throw Object.assign(
          new Error(`no usable capability plan for ${absolute}${detail.length > 0 ? `: ${detail}` : ''}`),
          { code: 'plan-unavailable' },
        )
      }
      return renderPlan(absolute, result.plan, result.warnings)
    } catch (error) {
      return `error ${error?.code ?? 'internal'}: ${error?.message ?? String(error)}`
    }
  }

  return defineTool({
    name: 'resident_capability',
    description:
      'Read the capability plan for an initialised project: active groups, agents, flows and model layers. Use it before assigning work in an unfamiliar project. It renders a resolved snapshot; resolution reads group content, but the tool never activates a group, injects rule text or changes project files. The snapshot can lag behind edits until the plan cache expires.',
    parameters: {
      action: { type: 'string', required: true, enum: CAPABILITY_ACTIONS, description: 'Operation to perform.' },
      project: { type: 'string', description: 'Absolute project directory; defaults to this session workspace.' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    execute,
  })
}

/**
 * Render a resolved plan as compact text.
 * @param {string} project - project directory.
 * @param {Record<string, any>} plan - normalized plan.
 * @param {unknown} warnings - warnings returned next to the plan.
 * @returns {string} model-facing text.
 */
function renderPlan(project, plan, warnings) {
  const lines = [`Capability plan for ${project}`]
  lines.push(`mode: ${String(plan.mode ?? 'project')}${plan.active === true ? ' (active)' : ''}`)
  const groups = [plan.core, ...(Array.isArray(plan.groups) ? plan.groups : [])]
  lines.push(`groups: ${listNames(groups)}`)
  lines.push('agents:')
  const agents = plan.agents !== null && typeof plan.agents === 'object' ? Object.values(plan.agents) : []
  if (agents.length === 0) lines.push('- (none)')
  let listedAgents = 0
  for (const agent of agents.slice(0, 20)) {
    if (agent === null || typeof agent !== 'object') continue
    const name = String(agent.name ?? 'unnamed')
    const group = String(agent.group ?? agent.label ?? '')
    const model = String(agent.model ?? '')
    const description = firstLine(agent.description)
    const suffix = [group, model].filter((value) => value.length > 0).join(', ')
    lines.push(`- ${name}${suffix.length > 0 ? ` (${suffix})` : ''}${description.length > 0 ? ` — ${description}` : ''}`)
    listedAgents += 1
  }
  appendMore(lines, agents.length, listedAgents)
  lines.push('flows:')
  const flows = Array.isArray(plan.flows) ? plan.flows : []
  if (flows.length === 0) lines.push('- (none)')
  let listedFlows = 0
  for (const flow of flows.slice(0, 20)) {
    if (flow === null || typeof flow !== 'object') continue
    const id = flowId(flow)
    const name = String(flow.name ?? '')
    const shown = id.length > 0 && name.length > 0 && !id.endsWith(`/${name}`) && id !== name
      ? `${id} (${name})`
      : id.length > 0 ? id : name
    const description = firstLine(flow.description)
    lines.push(`- ${shown.length > 0 ? shown : 'unnamed'}${description.length > 0 ? ` — ${description}` : ''}`)
    listedFlows += 1
  }
  appendMore(lines, flows.length, listedFlows)
  lines.push(`model layers: ${renderLayers(plan.model_layers, plan.model_default)}`)
  const allWarnings = [...new Set([
    ...(Array.isArray(plan.warnings) ? plan.warnings : []),
    ...(Array.isArray(warnings) ? warnings : []),
  ].map(String))]
  if (allWarnings.length > 0) {
    lines.push('warnings:')
    for (const warning of allWarnings.slice(0, 10)) lines.push(`- ${warning}`)
    appendMore(lines, allWarnings.length, 10)
  }
  return lines.join('\n')
}

/**
 * Render group names from either strings or `{name}` records.
 * @param {unknown} groups - plan groups.
 * @returns {string} comma-separated names, or `(none)`.
 */
function listNames(groups) {
  if (!Array.isArray(groups) || groups.length === 0) return '(none)'
  const names = [...new Set(groups
    .map((group) => (typeof group === 'string' ? group : group?.name))
    .filter((name) => typeof name === 'string' && name.length > 0))]
  return names.length === 0 ? '(none)' : names.join(', ')
}

/**
 * Whether a project already has a stack file.
 * @param {string} project - absolute project directory.
 * @returns {boolean} true when `.hnflow/stack.json` is a file.
 */
function defaultHasStack(project) {
  try {
    return statSync(path.join(project, '.hnflow', 'stack.json')).isFile()
  } catch {
    return false
  }
}

/**
 * Read a flow id, falling back to its group and flow id.
 * @param {Record<string, any>} flow - plan flow.
 * @returns {string} id.
 */
function flowId(flow) {
  if (typeof flow.id === 'string' && flow.id.length > 0) return flow.id
  const group = typeof flow.group === 'string' ? flow.group : ''
  const local = typeof flow.flow_id === 'string' ? flow.flow_id : typeof flow.name === 'string' ? flow.name : ''
  return [group, local].filter((part) => part.length > 0).join('/')
}

/**
 * Report how many entries were omitted.
 * @param {string[]} lines - output lines.
 * @param {number} total - total entries.
 * @param {number} shown - entries already printed.
 * @returns {void}
 */
function appendMore(lines, total, shown) {
  if (total > shown) lines.push(`- +${total - shown} more`)
}

/**
 * Join warnings for an error line.
 * @param {unknown} warnings - warnings list.
 * @returns {string} text.
 */
function warningText(warnings) {
  if (!Array.isArray(warnings)) return ''
  return warnings.map(String).slice(0, 3).join('; ')
}

/**
 * Render model layers and mark the default.
 * @param {unknown} layers - plan layers.
 * @param {unknown} fallback - default layer id.
 * @returns {string} comma-separated layers, or `(none)`.
 */
function renderLayers(layers, fallback) {
  if (!Array.isArray(layers) || layers.length === 0) return '(none)'
  const rows = layers
    .filter((layer) => layer !== null && typeof layer === 'object')
    .map((layer) => {
      const id = String(layer.id ?? '')
      if (id.length === 0) return ''
      const label = String(layer.label ?? '')
      const marker = id === fallback ? '*' : ''
      return `${id}${marker}${label.length > 0 ? ` (${label})` : ''}`
    })
    .filter((row) => row.length > 0)
  return rows.length === 0 ? '(none)' : rows.join(', ')
}

/**
 * First non-empty line of a string.
 * @param {unknown} value - description.
 * @returns {string} one line.
 */
function firstLine(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (text.length === 0) return ''
  const line = text.split(/\r?\n/u)[0].trim()
  return line.length > 120 ? `${line.slice(0, 117)}...` : line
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

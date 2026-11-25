/**
 * The `mcp_tools` / `mcp_call` gateway tools.
 *
 * Two fixed tools stand in for every MCP server a workspace's capability
 * groups declare. They connect on demand, so a server contributes prompt text
 * only when the model actually asks it something.
 */

import { defineTool } from './tool-schema.js'
import { callServerTool, findServer, listServerTools, planServers, resultText } from './mcp-gateway.js'

/** Description shared by both tools' failure text. */
const NO_WORKSPACE = 'error workspace-unavailable: this session has no workspace directory'

/**
 * First line of a tool description, bounded for a listing.
 * @param {string} description - raw description.
 * @returns {string} trimmed text.
 */
function shorten(description) {
  const text = String(description ?? '').replace(/\s+/gu, ' ').trim()
  return text.length > 140 ? `${text.slice(0, 139)}…` : text
}

/**
 * Build the gateway tool definitions.
 * @param {{ctx: Record<string, any>, cwdOf: (agent: unknown) => string | null, load: (ctx: Record<string, any>, specifier: string) => Promise<Record<string, any>>}} options - wiring.
 * @returns {Record<string, any>[]} tool definitions.
 */
export function createMcpTools(options) {
  const { ctx, cwdOf, load } = options

  /**
   * Resolve the enabled servers of the workspace's active groups.
   * @param {Record<string, any>} exec - execution context.
   * @returns {Promise<{cwd: string, entries: ReturnType<typeof planServers>}>} servers, or a thrown error with a code.
   */
  const serversOf = async (exec) => {
    const cwd = cwdOf(exec?.agent)
    if (cwd === null) throw Object.assign(new Error('this session has no workspace directory'), { code: 'workspace-unavailable' })
    const capability = ctx.get?.('capability')
    if (capability === undefined || typeof capability.planFor !== 'function') {
      throw Object.assign(new Error('ctx.capability is unavailable; HNFlow is not fully loaded'), { code: 'capability-unavailable' })
    }
    const plan = await capability.planFor(cwd)
    return { cwd, entries: planServers(plan) }
  }

  const listExecute = async (args, exec) => {
    try {
      const { cwd, entries } = await serversOf(exec)
      if (entries.length === 0) return `No MCP servers in the capability groups active for ${cwd}.`
      const wanted = typeof args.server === 'string' ? args.server.trim() : ''
      const target = wanted.length > 0 ? [findServer(entries, wanted)] : entries
      if (target.length === 1 && target[0] === null) {
        return `error unknown-server: expected one of ${entries.map((entry) => entry.serverName).join(', ')}`
      }
      const lines = []
      for (const entry of target) {
        try {
          const tools = await listServerTools(ctx, entry.config, load)
          lines.push(`- ${entry.serverName} (${tools.length} tool${tools.length === 1 ? '' : 's'})`)
          for (const tool of tools) lines.push(`  - ${tool.name}${tool.description === '' ? '' : ` — ${shorten(tool.description)}`}`)
        } catch (error) {
          lines.push(`- ${entry.serverName}: error unreachable: ${error?.message ?? String(error)}`)
        }
      }
      return lines.join('\n')
    } catch (error) {
      return `error ${error?.code ?? 'internal'}: ${error?.message ?? String(error)}`
    }
  }

  const callExecute = async (args, exec) => {
    try {
      const server = typeof args.server === 'string' ? args.server.trim() : ''
      if (server.length === 0) return 'error server-required: pass a server name from mcp_tools'
      const tool = typeof args.tool === 'string' ? args.tool.trim() : ''
      if (tool.length === 0) return 'error tool-required: pass a tool name from mcp_tools'
      const { entries } = await serversOf(exec)
      const entry = findServer(entries, server)
      if (entry === null) {
        const known = entries.length === 0 ? 'none active' : entries.map((item) => item.serverName).join(', ')
        return `error unknown-server: ${server} (active: ${known})`
      }
      const result = await callServerTool(
        ctx,
        entry.config,
        tool,
        args.arguments !== null && typeof args.arguments === 'object' && !Array.isArray(args.arguments) ? args.arguments : {},
        load,
      )
      return resultText(result)
    } catch (error) {
      return `error ${error?.code ?? 'internal'}: ${error?.message ?? String(error)}`
    }
  }

  return [
    defineTool({
      name: 'mcp_tools',
      description:
        'List the tools an MCP server from an active capability group offers. Servers are not mounted: this connects on demand and closes. Call it before `mcp_call` when you do not know the tool names; pass no server to list every active server.',
      parameters: {
        server: { type: 'string', description: 'Server name as listed by the tool; omit to list every active server.' },
      },
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      execute: listExecute,
    }),
    defineTool({
      name: 'mcp_call',
      description:
        'Call one tool on an MCP server from an active capability group. The connection is opened for this call only. Use `mcp_tools` first to learn the server and tool names.',
      parameters: {
        server: { type: 'string', required: true, description: 'Server name from `mcp_tools`.' },
        tool: { type: 'string', required: true, description: 'Tool name from `mcp_tools`.' },
        arguments: { type: 'object', additionalProperties: true, description: 'Arguments passed to the MCP tool.' },
      },
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      execute: callExecute,
    }),
  ]
}

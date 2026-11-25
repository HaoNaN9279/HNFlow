/**
 * On-demand MCP access for the model-facing gateway tools.
 *
 * Normally a DSH MCP row mounts a server at session start and registers every
 * one of its tools, so their schemas enter every request. HNFlow only keeps a
 * handful of servers and needs them rarely, so the gateway opens one
 * connection per call, asks it, and closes it: the model's tool list stays
 * exactly `mcp_tools` + `mcp_call`, and no prompt prefix depends on which
 * servers happen to be active.
 */

import { normalizeMcpEntry } from '../capability/lib/mcp.js'

/** Budget for connecting and answering `tools/list` (ms). */
const LIST_TIMEOUT_MS = 15_000

/** Budget for one `tools/call` (ms). */
const CALL_TIMEOUT_MS = 60_000

/** Loaded SDK modules per plugin context; a harness module import is cached. */
const moduleCache = new WeakMap()

/**
 * Load the MCP client SDK once per context.
 * @param {Record<string, any>} ctx - plugin context.
 * @param {(ctx: Record<string, any>, specifier: string) => Promise<Record<string, any>>} load - module loader.
 * @returns {Promise<{Client: any, StdioClientTransport: any, StreamableHTTPClientTransport: any}>} SDK pieces.
 */
async function loadSdk(ctx, load) {
  const cached = moduleCache.get(ctx)
  if (cached !== undefined) return cached
  const core = await load(ctx, '@modelcontextprotocol/client')
  const stdio = await load(ctx, '@modelcontextprotocol/client/stdio')
  const sdk = {
    Client: core.Client,
    StreamableHTTPClientTransport: core.StreamableHTTPClientTransport,
    StdioClientTransport: stdio.StdioClientTransport,
  }
  moduleCache.set(ctx, sdk)
  return sdk
}

/**
 * Build the transport for one normalized server config.
 * @param {Record<string, any>} sdk - SDK pieces.
 * @param {Record<string, any>} config - normalized client config.
 * @returns {any} unstarted transport.
 */
function createTransport(sdk, config) {
  if (config.transport === 'streamable-http') {
    return new sdk.StreamableHTTPClientTransport(new URL(String(config.url)), {
      requestInit: { headers: config.headers },
    })
  }
  return new sdk.StdioClientTransport({
    command: String(config.command),
    args: Array.isArray(config.args) ? config.args : [],
    env: config.env,
    cwd: config.cwd,
  })
}

/**
 * Connect, run one operation, always close.
 * @param {Record<string, any>} ctx - plugin context.
 * @param {Record<string, any>} config - normalized client config.
 * @param {(client: any, signal: AbortSignal) => Promise<any>} operation - work against the live client.
 * @param {number} timeoutMs - deadline for the whole call.
 * @param {(ctx: Record<string, any>, specifier: string) => Promise<Record<string, any>>} load - module loader.
 * @returns {Promise<any>} operation result.
 */
export async function withServer(ctx, config, operation, timeoutMs, load) {
  const sdk = await loadSdk(ctx, load)
  const client = new sdk.Client(
    { name: 'hnflow-mcp-gateway', version: '0.1.0' },
    { capabilities: {}, versionNegotiation: { mode: 'auto' } },
  )
  const transport = createTransport(sdk, config)
  const close = transport.close.bind(transport)
  let closing
  transport.close = () => (closing ??= close())
  const signal = AbortSignal.timeout(timeoutMs)
  try {
    await client.connect(transport, { signal, timeout: timeoutMs })
    return await operation(client, signal)
  } finally {
    await transport.close().catch(() => {})
  }
}

/**
 * Turn the plan's MCP map into gateway entries.
 * @param {Record<string, unknown> | null | undefined} plan - resolved plan.
 * @returns {{key: string, serverName: string, config: Record<string, any>}[]} enabled servers.
 */
export function planServers(plan) {
  const entries = []
  const mcp = plan?.mcp
  if (!mcp || typeof mcp !== 'object') return entries
  for (const [key, value] of Object.entries(mcp)) {
    const normalized = normalizeMcpEntry(key, value)
    if (normalized === null) continue
    entries.push({ key, serverName: normalized.serverName, config: normalized.config })
  }
  return entries
}

/**
 * Pick the entry a caller named, matching the server name or the plan key.
 * @param {{key: string, serverName: string, config: Record<string, any>}[]} entries - gateway entries.
 * @param {string} wanted - server name or key from the model.
 * @returns {{key: string, serverName: string, config: Record<string, any>} | null} match.
 */
export function findServer(entries, wanted) {
  return entries.find((entry) => entry.serverName === wanted || entry.key === wanted) ?? null
}

/**
 * List the tools one server offers.
 * @param {Record<string, any>} ctx - plugin context.
 * @param {Record<string, any>} config - normalized client config.
 * @param {(ctx: Record<string, any>, specifier: string) => Promise<Record<string, any>>} load - module loader.
 * @returns {Promise<{name: string, description: string}[]>} tool summaries.
 */
export async function listServerTools(ctx, config, load) {
  const response = await withServer(
    ctx,
    config,
    (client, signal) => client.request({ method: 'tools/list' }, { signal }),
    LIST_TIMEOUT_MS,
    load,
  )
  const tools = Array.isArray(response?.tools) ? response.tools : []
  return tools.map((tool) => ({
    name: String(tool?.name ?? ''),
    description: typeof tool?.description === 'string' ? tool.description : '',
  }))
}

/**
 * Call one tool on one server.
 * @param {Record<string, any>} ctx - plugin context.
 * @param {Record<string, any>} config - normalized client config.
 * @param {string} name - tool name as the server lists it.
 * @param {Record<string, unknown>} args - tool arguments.
 * @param {(ctx: Record<string, any>, specifier: string) => Promise<Record<string, any>>} load - module loader.
 * @returns {Promise<Record<string, unknown>>} raw `tools/call` result.
 */
export async function callServerTool(ctx, config, name, args, load) {
  return await withServer(
    ctx,
    config,
    (client, signal) => client.request({ method: 'tools/call', params: { name, arguments: args } }, { signal }),
    CALL_TIMEOUT_MS,
    load,
  )
}

/**
 * Flatten an MCP `tools/call` result into model-facing text.
 * @param {Record<string, unknown>} result - raw result.
 * @returns {string} text content, or JSON when the result is not text.
 */
export function resultText(result) {
  const content = Array.isArray(result?.content) ? result.content : []
  const texts = content
    .filter((part) => part !== null && typeof part === 'object' && part.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text)
  if (texts.length > 0) return texts.join('\n')
  if (result?.isError === true) return `error tool-failed: ${JSON.stringify(result)}`
  return JSON.stringify(result, null, 2)
}

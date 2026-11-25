/**
 * The MCP gateway: servers connect on demand, contribute no tools, and the two
 * fixed tools carry the whole surface.
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  callServerTool,
  findServer,
  listServerTools,
  planServers,
  resultText,
} from '../lib/mcp-gateway.js'
import { createMcpTools } from '../lib/mcp-tools.js'

const cwdOf = () => '/w'

/**
 * A fake MCP SDK that records one connection lifetime.
 * @param {Record<string, unknown>} response - value `client.request` resolves.
 * @returns {Record<string, any>} loader plus the recorded calls.
 */
function fakeSdk(response) {
  const calls = { connect: 0, request: [], close: 0, transport: null }
  class Client {
    async connect(transport) {
      calls.connect += 1
      calls.transport = transport
    }
    async request(message) {
      calls.request.push(message)
      return response
    }
  }
  class StdioClientTransport {
    constructor(options) {
      this.options = options
    }
    async close() {
      calls.close += 1
    }
  }
  class StreamableHTTPClientTransport {
    constructor(url, options) {
      this.url = url
      this.options = options
    }
    async close() {
      calls.close += 1
    }
  }
  const load = async (_ctx, specifier) =>
    specifier.endsWith('/stdio')
      ? { StdioClientTransport }
      : { Client, StreamableHTTPClientTransport }
  return { load, calls }
}

/**
 * A context whose capability service returns one plan.
 * @param {Record<string, unknown>} mcp - plan MCP map.
 * @returns {Record<string, any>} ctx.
 */
function fakeCtx(mcp) {
  return { get: (name) => (name === 'capability' ? { planFor: async () => ({ mcp }) } : undefined) }
}

test('planServers normalizes stdio and remote entries and drops disabled ones', () => {
  const entries = planServers({
    mcp: {
      'capability:code-intel_codegraph': { type: 'local', command: ['codegraph', 'serve'], enabled: true },
      'capability:code-intel_grep': { type: 'remote', url: 'https://example.test/mcp', enabled: true },
      'capability:code-intel_off': { type: 'remote', url: 'https://example.test/off', enabled: false },
    },
  })
  assert.deepEqual(
    entries.map((entry) => [entry.serverName, entry.config.transport]),
    [
      ['vibe_code-intel_codegraph', 'stdio'],
      ['vibe_code-intel_grep', 'streamable-http'],
    ],
  )
  assert.deepEqual(entries[0].config.args, ['serve'])
  assert.equal(findServer(entries, 'vibe_code-intel_grep').config.url, 'https://example.test/mcp')
  assert.equal(findServer(entries, 'nope'), null)
})

test('planServers tolerates a plan without MCP', () => {
  assert.deepEqual(planServers(null), [])
  assert.deepEqual(planServers({ mcp: {} }), [])
})

test('listServerTools connects, lists, and always closes', async () => {
  const sdk = fakeSdk({ tools: [{ name: 'search', description: 'find code' }] })
  const tools = await listServerTools({}, { transport: 'stdio', command: 'x' }, sdk.load)
  assert.deepEqual(tools, [{ name: 'search', description: 'find code' }])
  assert.equal(sdk.calls.connect, 1)
  assert.deepEqual(sdk.calls.request[0], { method: 'tools/list' })
  assert.equal(sdk.calls.close, 1)
})

test('callServerTool forwards arguments and closes on failure too', async () => {
  const sdk = fakeSdk({ content: [{ type: 'text', text: 'ok' }] })
  const result = await callServerTool({}, { transport: 'stdio', command: 'x' }, 'run', { q: 1 }, sdk.load)
  assert.equal(resultText(result), 'ok')
  assert.deepEqual(sdk.calls.request[0], { method: 'tools/call', params: { name: 'run', arguments: { q: 1 } } })
  assert.equal(sdk.calls.close, 1)

  const failing = fakeSdk({})
  failing.load = async () => ({
    Client: class {
      async connect() {
        throw new Error('boom')
      }
    },
    StdioClientTransport: class {
      async close() {
        failing.calls.close += 1
      }
    },
    StreamableHTTPClientTransport: class {},
  })
  await assert.rejects(() => callServerTool({}, { transport: 'stdio', command: 'x' }, 'run', {}, failing.load), /boom/u)
  assert.equal(failing.calls.close, 1)
})

test('resultText prefers text parts and falls back to JSON', () => {
  assert.equal(resultText({ content: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] }), 'a\nb')
  assert.deepEqual(JSON.parse(resultText({ structuredContent: { ok: true } })), { structuredContent: { ok: true } })
})

test('mcp_tools reports an empty plan instead of connecting', async () => {
  const sdk = fakeSdk({ tools: [] })
  const [list] = createMcpTools({ ctx: fakeCtx({}), cwdOf, load: sdk.load })
  const text = await list.execute({}, {})
  assert.match(text, /No MCP servers/u)
  assert.equal(sdk.calls.connect, 0)
})

test('mcp_tools lists one server and mcp_call rejects an unknown one', async () => {
  const sdk = fakeSdk({ tools: [{ name: 'search', description: 'find code' }] })
  const [list, call] = createMcpTools({
    ctx: fakeCtx({ 'capability:core_demo': { type: 'remote', url: 'https://example.test/mcp' } }),
    cwdOf,
    load: sdk.load,
  })
  const text = await list.execute({}, {})
  assert.match(text, /vibe_core_demo \(1 tool\)/u)
  assert.match(text, /search — find code/u)
  const missing = await call.execute({ server: 'nope', tool: 'search' }, {})
  assert.match(missing, /error unknown-server/u)
  assert.match(missing, /vibe_core_demo/u)
})

test('mcp_call validates its arguments before connecting', async () => {
  const sdk = fakeSdk({})
  const [, call] = createMcpTools({ ctx: fakeCtx({}), cwdOf, load: sdk.load })
  // defineTool rejects a missing required argument before `execute` runs.
  await assert.rejects(() => call.execute({}, {}), (error) => error.code === 'INVALID_ARGS' && /arguments\.(server|tool)/u.test(error.message))
  await assert.rejects(() => call.execute({ server: 'x' }, {}), (error) => error.code === 'INVALID_ARGS' && /arguments\.tool/u.test(error.message))
  assert.equal(sdk.calls.connect, 0)
})

import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { appendInitialAgent } from '../index.js'
import { createMainAgentSessions } from '../lib/resident/main-sessions.js'
import { createResidentSessionLedger } from '../lib/resident/session-ledger.js'
import { createResidentSessionTool } from '../lib/resident/session-tool.js'

async function workspace(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-main-sessions-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  return root
}

function harness(root, options = {}) {
  const created = []
  const attached = []
  const pinned = []
  const renamed = []
  const selected = []
  const disposed = []
  const detached = []
  const workspacesCreated = []
  const live = new Map()
  const workspace = {
    path: root,
    sessionIds: options.sessionIds ?? [],
    async attachSession(id) {
      if (options.attachError === true) throw new Error('attach failed')
      attached.push(id)
      this.sessionIds.push(id)
    },
    async detachSession(id) { detached.push(id); this.sessionIds = this.sessionIds.filter((value) => value !== id) },
    async pinSession(id) { pinned.push(id) },
  }
  const title = () => ({
    get: (session) => ({ title: session?.title ?? '' }),
    rename: (session, value) => { session.title = value; renamed.push([session.id, value]) },
  })
  const registry = {
    async resolveByPath(value) {
      if (options.missingWorkspace === true) return undefined
      return path.resolve(value).toLowerCase() === path.resolve(root).toLowerCase() ? workspace : undefined
    },
    async create(value) {
      if (options.registryCreateError === true) throw new Error('create failed')
      assert.equal(path.resolve(value).toLowerCase(), path.resolve(root).toLowerCase())
      workspacesCreated.push(value)
      return workspace
    },
  }
  const agents = {
    async create(input) {
      const agent = {
        id: input.sessionId,
        session: {
          id: input.sessionId,
          title: '',
          events: [],
          append(type, data) { this.events.push({ type, data }) },
        },
      }
      await input.setup?.({})
      live.set(input.sessionId, agent)
      created.push({ input, agent })
      return { agent, dispose: async () => { disposed.push(agent.id) } }
    },
    get: (id) => live.get(id),
  }
  return {
    created,
    attached,
    pinned,
    renamed,
    selected,
    disposed,
    detached,
    workspacesCreated,
    live,
    sessions: createMainAgentSessions({
      agents: options.agents ?? (() => agents),
      agentPresets: options.presets ?? (() => ({ async mount() { if (options.mountError === true) { const error = new Error('missing preset'); error.code = 'agent-preset/not-found'; throw error } } })),
      agentDefaultModel: options.model ?? (() => ({ currentSelection: () => ({ provider: 'p', model: 'm', reasoningEffort: 'low' }) })),
      workspaceRegistry: options.registry ?? (() => registry),
      sessionTitle: title,
      ledger: options.ledger,
      selectInitialAgent: options.select ?? (async (agent, name) => { selected.push(name); await appendInitialAgent(agent, name) }),
      now: () => '2026-12-02T00:00:00.000Z',
    }),
  }
}

test('creates a main-agent session in its workspace and ledger', async (t) => {
  const root = await workspace(t)
  const ledger = createResidentSessionLedger({ root: path.join(root, 'resident') })
  await ledger.open()
  const h = harness(root, { ledger })

  const item = await h.sessions.create({ agent: 'metis', cwd: root, topic: 'Metis · design', taskId: 'T0062', designRef: 'docs/designs/agent-session-model.md' })

  assert.equal(item.agent, 'metis')
  assert.equal(item.title, 'Metis · design')
  assert.equal(item.taskId, 'T0062')
  assert.equal(item.designRef, 'docs/designs/agent-session-model.md')
  assert.equal(h.created.length, 1)
  assert.deepEqual(h.created[0].input.meta, { cwd: root, agentPreset: 'hnflow' })
  assert.equal(h.created[0].input.agentOptions.provider, 'p')
  assert.deepEqual(h.attached, [item.id])
  assert.deepEqual(h.pinned, [item.id])
  assert.deepEqual(h.selected, ['metis'])
  assert.deepEqual(h.created[0].agent.session.events.map((entry) => entry.type), ['command/run', 'command/done'])
  assert.equal(h.created[0].agent.session.events[0].data.name, '/capability-agent')
  assert.equal(h.created[0].agent.session.events[0].data.args, 'metis')
  assert.deepEqual(h.renamed, [[item.id, 'Metis · design']])
  assert.equal(ledger.query({ agent: 'metis' }).length, 1)
})

test('find returns at most three recent candidates for the same agent and task', async (t) => {
  const root = await workspace(t)
  const ledger = createResidentSessionLedger({ root: path.join(root, 'resident') })
  await ledger.open()
  await ledger.upsert({ workspace: root, id: 'a', agent: 'athena', title: 'a', taskId: 'T0001', lastActive: '2026-12-01T00:00:00.000Z' })
  await ledger.upsert({ workspace: root, id: 'b', agent: 'athena', title: 'b', taskId: 'T0001', lastActive: '2026-12-02T00:00:00.000Z' })
  await ledger.upsert({ workspace: root, id: 'c', agent: 'metis', title: 'c', taskId: 'T0001', lastActive: '2026-12-02T00:00:00.000Z' })
  await ledger.upsert({ workspace: root, id: 'd', agent: 'athena', title: 'd', taskId: 'T0001', lastActive: '2026-11-30T00:00:00.000Z' })
  await ledger.upsert({ workspace: root, id: 'e', agent: 'athena', title: 'e', taskId: 'T0001', lastActive: '2026-11-29T00:00:00.000Z' })
  const h = harness(root, { ledger })

  const found = h.sessions.find({ agent: 'athena', cwd: root, taskId: 'T0001' })
  assert.deepEqual(found.map((item) => item.id), ['b', 'a', 'd'])
})

test('open reattaches a live ledger session', async (t) => {
  const root = await workspace(t)
  const ledger = createResidentSessionLedger({ root: path.join(root, 'resident') })
  await ledger.open()
  await ledger.upsert({ workspace: root, id: 'live', agent: 'hephaestus', title: 'H', lastActive: '2026-12-02T00:00:00.000Z' })
  const h = harness(root, { ledger })
  h.live.set('live', { id: 'live', session: { id: 'live', title: 'H' } })

  const item = await h.sessions.open('live')
  assert.equal(item.id, 'live')
  assert.deepEqual(h.attached, ['live'])
  assert.deepEqual(h.pinned, ['live'])

  await assert.rejects(h.sessions.open('missing'), { code: 'session-missing' })
})

test('find drops sessions older than fourteen days', async (t) => {
  const root = await workspace(t)
  const ledger = createResidentSessionLedger({ root: path.join(root, 'resident') })
  await ledger.open()
  await ledger.upsert({ workspace: root, id: 'old', agent: 'athena', title: 'old', lastActive: '2020-01-01T00:00:00.000Z' })
  await ledger.upsert({ workspace: root, id: 'new', agent: 'athena', title: 'new', lastActive: new Date().toISOString() })
  const h = harness(root, { ledger })

  const found = h.sessions.find({ agent: 'athena', cwd: root })
  assert.deepEqual(found.map((item) => item.id), ['new'])
})

test('create without a topic uses the agent default title', async (t) => {
  const root = await workspace(t)
  const ledger = createResidentSessionLedger({ root: path.join(root, 'resident') })
  await ledger.open()
  const h = harness(root, { ledger })

  const item = await h.sessions.create({ agent: 'hephaestus', cwd: root })
  assert.equal(item.title, 'Hephaestus · new')
  assert.deepEqual(h.renamed, [[item.id, 'Hephaestus · new']])
})

test('rejects invalid agents and missing directories', async (t) => {
  const root = await workspace(t)
  const ledger = createResidentSessionLedger({ root: path.join(root, 'resident') })
  await ledger.open()
  const h = harness(root, { ledger })

  await assert.rejects(h.sessions.create({ agent: 'zeus', cwd: root }), { code: 'agent-invalid' })
  await assert.rejects(h.sessions.create({ agent: 'athena', cwd: path.join(root, 'missing') }), { code: 'cwd-invalid' })
})

test('registers a workspace that does not exist in the host yet', async (t) => {
  const root = await workspace(t)
  const ledger = createResidentSessionLedger({ root: path.join(root, 'resident') })
  await ledger.open()
  const h = harness(root, { ledger, missingWorkspace: true })

  await h.sessions.create({ agent: 'athena', cwd: root })
  assert.deepEqual(h.workspacesCreated, [root])
})

test('keeps ledgers isolated per workspace', async (t) => {
  const first = await workspace(t)
  const second = await workspace(t)
  const ledger = createResidentSessionLedger({ root: path.join(first, 'resident') })
  await ledger.open()
  await ledger.upsert({ workspace: first, id: 'a', agent: 'athena', title: 'a', lastActive: new Date().toISOString() })
  await ledger.upsert({ workspace: second, id: 'b', agent: 'athena', title: 'b', lastActive: new Date().toISOString() })
  const h = harness(first, { ledger })

  assert.deepEqual(h.sessions.find({ agent: 'athena', cwd: first }).map((item) => item.id), ['a'])
  assert.deepEqual(h.sessions.find({ agent: 'athena', cwd: second }).map((item) => item.id), ['b'])
})

test('open rejects dead, archived and non-main sessions', async (t) => {
  const root = await workspace(t)
  const ledger = createResidentSessionLedger({ root: path.join(root, 'resident') })
  await ledger.open()
  await ledger.upsert({ workspace: root, id: 'dead', agent: 'athena', title: 'dead', state: 'active', lastActive: new Date().toISOString() })
  await ledger.upsert({ workspace: root, id: 'archived', agent: 'athena', title: 'archived', state: 'archived', lastActive: new Date().toISOString() })
  await ledger.upsert({ workspace: root, id: 'other', agent: 'zeus', title: 'other', state: 'active', lastActive: new Date().toISOString() })
  const h = harness(root, { ledger })

  await assert.rejects(h.sessions.open('dead'), { code: 'session-missing' })
  await assert.rejects(h.sessions.open('archived'), { code: 'session-missing' })
  await assert.rejects(h.sessions.open('other'), { code: 'session-missing' })
})

test('reports missing host services', async (t) => {
  const root = await workspace(t)
  const ledger = createResidentSessionLedger({ root: path.join(root, 'resident') })
  await ledger.open()

  await assert.rejects(harness(root, { ledger, agents: () => undefined }).sessions.create({ agent: 'athena', cwd: root }), { code: 'agents-unavailable' })
  await assert.rejects(harness(root, { ledger, presets: () => undefined }).sessions.create({ agent: 'athena', cwd: root }), { code: 'preset-unavailable' })
  await assert.rejects(harness(root, { ledger, model: () => ({ currentSelection: () => undefined }) }).sessions.create({ agent: 'athena', cwd: root }), { code: 'model-unavailable' })
  await assert.rejects(harness(root, { ledger, registry: () => undefined }).sessions.create({ agent: 'athena', cwd: root }), { code: 'workspace-unavailable' })
})

test('disposes the agent when attach or ledger write fails', async (t) => {
  const root = await workspace(t)
  const ledger = createResidentSessionLedger({ root: path.join(root, 'resident') })
  await ledger.open()

  const attach = harness(root, { ledger, attachError: true })
  await assert.rejects(attach.sessions.create({ agent: 'athena', cwd: root }), { code: 'workspace-attach-failed' })
  assert.equal(attach.disposed.length, 1)

  const broken = harness(root, { ledger: { async upsert() { throw new Error('disk full') } } })
  await assert.rejects(broken.sessions.create({ agent: 'athena', cwd: root }), { code: 'session-failed' })
  assert.equal(broken.disposed.length, 1)
  assert.equal(broken.detached.length, 1)
})

test('maps workspace, preset and persona failures to readable errors', async (t) => {
  const root = await workspace(t)
  const ledger = createResidentSessionLedger({ root: path.join(root, 'resident') })
  await ledger.open()

  await assert.rejects(harness(root, { ledger, missingWorkspace: true, registryCreateError: true }).sessions.create({ agent: 'athena', cwd: root }), { code: 'workspace-create-failed' })
  await assert.rejects(harness(root, { ledger, mountError: true }).sessions.create({ agent: 'athena', cwd: root }), { code: 'preset-unavailable' })

  const persona = harness(root, { ledger, select: async () => { throw new Error('persona failed') } })
  await assert.rejects(persona.sessions.create({ agent: 'athena', cwd: root }), { code: 'session-failed' })
  assert.equal(persona.disposed.length, 1)
  assert.equal(persona.detached.length, 1)
})

test('the session tool lists, creates and opens', async (t) => {
  const root = await workspace(t)
  const ledger = createResidentSessionLedger({ root: path.join(root, 'resident') })
  await ledger.open()
  const h = harness(root, { ledger })
  const tool = createResidentSessionTool({ sessions: h.sessions, cwdOf: () => root })

  const created = await tool.execute({ action: 'create', agent: 'athena', topic: 'Athena · task' }, { agent: {} })
  assert.match(created, /^created session-/)
  const listed = await tool.execute({ action: 'list' }, { agent: {} })
  assert.match(listed, /Athena · task/)
  const id = listed.split(' ')[0]
  const opened = await tool.execute({ action: 'open', session_id: id }, { agent: {} })
  assert.match(opened, /^opened /)
})

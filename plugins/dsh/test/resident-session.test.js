import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { createResidentSession } from '../lib/resident/session.js'
import { createResidentRoutes, RESIDENT_ROUTES } from '../lib/resident/routes.js'

/**
 * Build a session harness rooted at a temporary workspace.
 * @param {import('node:test').TestContext} t - test context.
 * @param {{live?: Record<string, any>, persisted?: Record<string, any>[]}} [options] - host rows.
 * @returns {Promise<Record<string, any>>} harness.
 */
async function harness(t, options = {}) {
  const root = options.root ?? await mkdtemp(path.join(os.tmpdir(), 'dsh-zeus-session-'))
  if (options.root === undefined) t.after(() => rm(root, { recursive: true, force: true }))
  const calls = []
  const workspace = {
    path: root,
    sessionIds: [],
    async attachSession(id) { calls.push(['attach', id]); this.sessionIds.unshift(id) },
  }
  let created = 0
  const sessions = options.live ?? {}
  const persistence = options.persisted ?? []
  const session = createResidentSession({
    agents: () => ({
      get(id) { return sessions[id] },
      async create(spec) {
        created += 1
        calls.push(['create', spec])
        const id = spec.sessionId
        const agent = {
          id,
          session: { id, header: { id, cwd: spec.meta.cwd, agentPreset: 'resident' } },
        }
        sessions[id] = agent
        return { agent }
      },
    }),
    agentPresets: () => ({ async mount() { calls.push(['mount']) } }),
    agentDefaultModel: () => ({
      currentSelection: () => ({ provider: 'p', model: 'm', reasoningEffort: 'low' }),
    }),
    workspaceRegistry: () => ({
      async resolveByPath(target) { return target === root ? workspace : undefined },
      async create(target) { calls.push(['workspace', target]); return workspace },
      ...(options.pin === false ? {} : {
        async pinSession(id) {
          calls.push(['pin', id])
          if (options.pinError !== undefined) throw options.pinError
        },
      }),
      list: () => [workspace],
    }),
    sessionPersistence: () => ({ async list() { return persistence } }),
    sessionTitle: () => ({
      get() { return { title: 'New' } },
      async rename(session) { calls.push(['rename', session.header.id]) },
    }),
    settings: { current: () => ({ workspaceDirEffective: root, zeusDir: path.join(root, 'zeus') }) },
  })
  return { root, workspace, calls, session, created: () => created }
}

test('Zeus creates a session in the workspace, attaches, pins and titles it', async (t) => {
  const harnessed = await harness(t)
  const result = await harnessed.session.ensure()
  assert.equal(result.created, true)
  assert.equal(result.cwd, harnessed.root)
  assert.ok(result.sessionId.startsWith('session-'))
  assert.deepEqual(harnessed.workspace.sessionIds, [result.sessionId])
  assert.ok(harnessed.calls.some(([kind]) => kind === 'attach'))
  assert.ok(harnessed.calls.some(([kind]) => kind === 'pin'))
  assert.ok(harnessed.calls.some(([kind, id]) => kind === 'rename' && id === result.sessionId))
  assert.equal(harnessed.created(), 1)
})

test('Zeus reuses the live session rooted at the workspace', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dsh-zeus-reuse-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const live = {
    'session-1': { id: 'session-1', session: { id: 'session-1', header: { id: 'session-1', cwd: root, agentPreset: 'resident' } } },
  }
  const harnessed = await harness(t, { live, root })
  const result = await harnessed.session.ensure({ sessionId: 'session-1' })
  assert.deepEqual(result, { sessionId: 'session-1', created: false, cwd: harnessed.root })
  assert.equal(harnessed.created(), 0)
})

test('Zeus forceNew creates a fresh session even when a persisted one exists', async (t) => {
  const persisted = [{ header: { id: 's-old', cwd: '', agentPreset: 'resident', createdAt: Date.now() } }]
  const harnessed = await harness(t, { persisted })
  persisted[0].header.cwd = harnessed.root
  const result = await harnessed.session.ensure({ forceNew: true })
  assert.equal(result.created, true)
  assert.notEqual(result.sessionId, 's-old')
  assert.equal(harnessed.created(), 1)
  assert.ok(harnessed.calls.some(([kind]) => kind === 'attach'))
  assert.ok(harnessed.calls.some(([kind]) => kind === 'pin'))
  assert.ok(harnessed.calls.some(([kind, id]) => kind === 'rename' && id === result.sessionId))
})

test('two concurrent forceNew calls create two sessions instead of sharing pending', async (t) => {
  const harnessed = await harness(t)
  const [first, second] = await Promise.all([
    harnessed.session.ensure({ forceNew: true }),
    harnessed.session.ensure({ forceNew: true }),
  ])
  assert.notEqual(first.sessionId, second.sessionId)
  assert.equal(harnessed.created(), 2)
  assert.equal(harnessed.workspace.sessionIds.length, 2)
})

test('a requested non-resident session is never adopted', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dsh-zeus-nonresident-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const live = {
    'session-plain': { id: 'session-plain', session: { id: 'session-plain', header: { id: 'session-plain', cwd: root, agentPreset: 'hnflow' } } },
  }
  const harnessed = await harness(t, { live, root })
  const result = await harnessed.session.ensure({ sessionId: 'session-plain' })
  assert.equal(result.created, true)
  assert.notEqual(result.sessionId, 'session-plain')
})

test('a missing pin API fails instead of returning an unpinned Zeus', async (t) => {
  const harnessed = await harness(t, { pin: false })
  await assert.rejects(harnessed.session.ensure(), { code: 'workspace-pin-failed' })
})

test('a failed pin is surfaced instead of silently skipping', async (t) => {
  const harnessed = await harness(t, { pinError: new Error('archived') })
  await assert.rejects(harnessed.session.ensure(), { code: 'workspace-pin-failed' })
})

test('Zeus reuses a persisted session after restart', async (t) => {
  const persisted = [{ header: { id: 's-old', cwd: '', agentPreset: 'resident', createdAt: Date.now() } }]
  const harnessed = await harness(t, { persisted })
  persisted[0].header.cwd = harnessed.root
  const result = await harnessed.session.ensure()
  assert.deepEqual(result, { sessionId: 's-old', created: false, cwd: harnessed.root })
})

test('a requested session in another cwd is replaced by the workspace session', async (t) => {
  const other = await mkdtemp(path.join(os.tmpdir(), 'dsh-zeus-other-'))
  t.after(() => rm(other, { recursive: true, force: true }))
  const live = {
    's-other': { id: 's-other', session: { id: 's-other', header: { id: 's-other', cwd: other, agentPreset: 'resident' } } },
  }
  const harnessed = await harness(t, { live })
  const result = await harnessed.session.ensure({ sessionId: 's-other' })
  assert.equal(result.created, true)
  assert.notEqual(result.sessionId, 's-other')
})

test('concurrent clicks share one creation', async (t) => {
  const harnessed = await harness(t)
  const [first, second] = await Promise.all([harnessed.session.ensure(), harnessed.session.ensure()])
  assert.equal(first.sessionId, second.sessionId)
  assert.equal(harnessed.created(), 1)
})

test('the session route maps creation and errors without history routes', async () => {
  let bootstrapped = null
  const service = { bootstrapSession: async (input) => { bootstrapped = input; return { sessionId: 's-new', created: true, cwd: '/w' } } }
  const routes = createResidentRoutes({ service })
  assert.deepEqual(routes.map((entry) => entry.path), [
    RESIDENT_ROUTES.tasks,
    RESIDENT_ROUTES.task,
    RESIDENT_ROUTES.reply,
    RESIDENT_ROUTES.config,
    RESIDENT_ROUTES.session,
    RESIDENT_ROUTES.threads,
    RESIDENT_ROUTES.thread,
    RESIDENT_ROUTES.threadHandoff,
    RESIDENT_ROUTES.threadRoute,
  ])
  const entry = routes.find((route) => route.path === RESIDENT_ROUTES.session)
  const response = await entry.fetch(new Request('http://host/api/resident/session', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ forceNew: true }),
  }))
  assert.deepEqual(await response.json(), { ok: true, sessionId: 's-new', created: true, cwd: '/w' })
  assert.deepEqual(bootstrapped, { sessionId: undefined, forceNew: true })

  const failing = createResidentRoutes({
    service: { bootstrapSession: async () => { throw Object.assign(new Error('bad'), { code: 'workspace-dir-invalid' }) } },
  }).find((route) => route.path === RESIDENT_ROUTES.session)
  const bad = await failing.fetch(new Request('http://host/api/resident/session', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  }))
  assert.equal(bad.status, 400)
  const bare = createResidentRoutes({
    service: { bootstrapSession: async () => { throw Object.assign(new Error('missing'), { code: 'session-unavailable' }) } },
  }).find((route) => route.path === RESIDENT_ROUTES.session)
  const unavailable = await bare.fetch(new Request('http://host/api/resident/session', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  }))
  assert.equal(unavailable.status, 503)
})

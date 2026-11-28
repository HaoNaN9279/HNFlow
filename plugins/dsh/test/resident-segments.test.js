/**
 * Segment switching: archive the displayed segment, create the successor and
 * seed it with the previous summary and the open tasks.
 */

import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { createResidentRoutes, RESIDENT_ROUTES } from '../lib/resident/routes.js'
import { createResidentSegments, segmentSeed } from '../lib/resident/segments.js'
import { createResidentService } from '../lib/resident/service.js'

/** @returns {{id:number, summary:string, items:Array<{role:string,text:string}>}} */
function fakeEpoch() {
  return {
    id: 1,
    summary: '把历史页做完',
    items: [
      { role: 'user', text: '继续P3' },
      { role: 'assistant', text: '历史页完成' },
    ],
  }
}

/**
 * @param {{archive?: Function, create?: Function, get?: Function}} [options] - overrides.
 * @returns {{segments: any, calls: any[], mounts: string[], attached: string[], injected: any[], archived: string[]}}
 */
function harness(options = {}) {
  const calls = []
  const mounts = []
  const attached = []
  const injected = []
  const archived = []
  const nextAgent = {
    id: 's-next',
    session: { id: 's-next' },
    inject: (message) => injected.push(message),
  }
  const registry = {
    get: options.get ?? ((sessionId) => sessionId === 's-old'
      ? { session: { id: 's-old', header: { cwd: '/repo' } } }
      : undefined),
    create: options.create ?? (async (request) => {
      calls.push(request)
      await request.setup({})
      return { agent: nextAgent, dispose: async () => {} }
    }),
  }
  const segments = createResidentSegments({
    epochs: {
      archive: options.archive ?? (async (sessionId) => {
        archived.push(sessionId)
        return { ...fakeEpoch(), sessionId }
      }),
    },
    store: { listTasks: async () => [{ id: 'RT-0001', status: 'queued', title: '写 T0028' }] },
    agents: () => registry,
    agentPresets: () => ({ mount: async (_ctx, id) => { mounts.push(id) } }),
    agentDefaultModel: () => ({ currentSelection: () => ({ provider: 'deepseek', model: 'chat', reasoningEffort: 'high' }) }),
    workspaces: () => ({
      list: () => [{ path: '/repo', attachSession: async (id) => { attached.push(id) } }],
    }),
    loadUserMessage: () => (input) => input,
  })
  return { segments, calls, mounts, attached, injected, archived }
}

test('a segment archives, creates a resident session and seeds it', async () => {
  const { segments, calls, mounts, attached, injected, archived } = harness()
  const result = await segments.create({ sessionId: 's-old' })
  assert.equal(result.sessionId, 's-next')
  assert.equal(result.seeded, true)
  assert.deepEqual(archived, ['s-old'])
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].meta, { cwd: '/repo', agentPreset: 'resident' })
  assert.equal(calls[0].agentOptions.provider, 'deepseek')
  assert.equal(calls[0].agentOptions.model, 'chat')
  assert.equal(calls[0].agentOptions.reasoningEffort, 'high')
  assert.match(String(calls[0].sessionId), /^session-[0-9a-f-]{36}$/u)
  assert.deepEqual(mounts, ['resident'])
  assert.deepEqual(attached, ['s-next'])
  assert.equal(injected.length, 1)
  assert.equal(injected[0].source.kind, 'user')
  assert.match(injected[0].content[0].text, /上一段 #1/u)
  assert.match(injected[0].content[0].text, /RT-0001 \[queued\] 写 T0028/u)
})

test('a missing host, preset or cwd leaves the archive and reports a code', async () => {
  const archived = []
  const missingAgents = createResidentSegments({
    epochs: { archive: async () => { archived.push(1); return fakeEpoch() } },
    store: { listTasks: async () => [] },
    agents: () => undefined,
    loadUserMessage: () => (input) => input,
  })
  await assert.rejects(
    missingAgents.create({ sessionId: 's1' }),
    (error) => error.code === 'agents-unavailable',
  )
  assert.equal(archived.length, 1, 'the archive is kept without the agent service')

  const noPreset = createResidentSegments({
    epochs: { archive: async () => fakeEpoch() },
    store: { listTasks: async () => [] },
    agents: () => ({ create: async () => ({ agent: {} }) }),
    agentPresets: () => undefined,
    loadUserMessage: () => (input) => input,
  })
  await assert.rejects(
    noPreset.create({ sessionId: 's1' }),
    (error) => error.code === 'preset-unavailable',
  )

  const noModel = createResidentSegments({
    epochs: { archive: async () => { archived.push(2); return fakeEpoch() } },
    store: { listTasks: async () => [] },
    agents: () => ({ create: async () => ({ agent: {} }) }),
    agentPresets: () => ({ mount: async () => {} }),
    agentDefaultModel: () => ({ currentSelection: () => ({}) }),
    loadUserMessage: () => (input) => input,
  })
  await assert.rejects(
    noModel.create({ sessionId: 's1', cwd: '/repo' }),
    (error) => error.code === 'model-unavailable',
  )
  assert.equal(archived.length, 2, 'the archive is kept when the model is missing')

  const noCwd = createResidentSegments({
    epochs: { archive: async () => { archived.push(3); return fakeEpoch() } },
    store: { listTasks: async () => [] },
    agents: () => ({ get: () => undefined, create: async () => ({ agent: {} }) }),
    agentPresets: () => ({ mount: async () => {} }),
    loadUserMessage: () => (input) => input,
  })
  await assert.rejects(
    noCwd.create({ sessionId: 's1' }),
    (error) => error.code === 'cwd-missing',
  )
  assert.equal(archived.length, 3, 'the archive is kept when no cwd can be derived')
})

test('a rejected creation reports segment-failed and an inject failure is not fatal', async () => {
  const { segments } = harness({
    create: async () => { throw new Error('no') },
  })
  await assert.rejects(
    segments.create({ sessionId: 's-old' }),
    (error) => error.code === 'segment-failed',
  )

  const noInject = harness({
    create: async (request) => {
      await request.setup({})
      return { agent: { id: 's-next', session: { id: 's-next' }, inject: () => { throw new Error('nope') } }, dispose: async () => {} }
    },
  })
  const result = await noInject.segments.create({ sessionId: 's-old', cwd: '/repo' })
  assert.equal(result.seeded, false)
})

test('the seed keeps every open task under the length cap', () => {
  const items = Array.from({ length: 6 }, (_, index) => ({ role: 'user', text: '中'.repeat(200) + index }))
  const tasks = Array.from({ length: 5 }, (_, index) => ({ id: `RT-000${index + 1}`, status: 'queued', title: `任务${index + 1}` }))
  const seed = segmentSeed({ id: 2, summary: '摘要'.repeat(200), items }, tasks)
  assert.ok(seed.length <= 1200)
  for (const task of tasks) assert.match(seed, new RegExp(task.id, 'u'))
})

test('the segment route returns the new session and maps errors', async () => {
  const service = createResidentService({
    store: {},
    segments: {
      create: async ({ sessionId }) => ({
        epoch: { ...fakeEpoch(), sessionId },
        sessionId: 's-next',
        seeded: true,
      }),
    },
  })
  const entry = createResidentRoutes({ service }).find((route) => route.path === RESIDENT_ROUTES.segment)
  const post = (body) => entry.fetch(new Request('http://host/api/resident/segment', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }))
  const response = await post({ sessionId: 's-old' })
  assert.equal(response.status, 200)
  assert.equal((await response.json()).sessionId, 's-next')

  assert.equal((await post({})).status, 400)

  const failing = (code) => createResidentRoutes({
    service: createResidentService({
      store: {},
      segments: { create: async () => { const error = new Error(code); error.code = code; throw error } },
    }),
  }).find((route) => route.path === RESIDENT_ROUTES.segment)
  const failWith = async (code) => (await failing(code).fetch(new Request('http://host/api/resident/segment', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's-old' }),
  }))).status
  assert.equal(await failWith('cwd-missing'), 400)
  assert.equal(await failWith('model-unavailable'), 503)
  assert.equal(await failWith('preset-unavailable'), 503)

  const bare = createResidentRoutes({ service: createResidentService({ store: {} }) })
    .find((route) => route.path === RESIDENT_ROUTES.segment)
  const unavailable = await bare.fetch(new Request('http://host/api/resident/segment', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's-old' }),
  }))
  assert.equal(unavailable.status, 503)
  assert.equal((await unavailable.json()).code, 'segment-unavailable')
})

test('the session route bootstraps and maps failures', async () => {
  const service = createResidentService({
    store: {},
    segments: {
      bootstrap: async (input) => ({ sessionId: 's-created', created: true, cwd: input.cwd ?? '/tmp' }),
    },
  })
  const entry = createResidentRoutes({ service }).find((route) => route.path === RESIDENT_ROUTES.session)
  const post = (body) => entry.fetch(new Request('http://host/api/resident/session', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }))
  const response = await post({ cwd: '/tmp' })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { ok: true, sessionId: 's-created', created: true, cwd: '/tmp' })
  assert.equal((await post('{')).status, 400)

  const badCwd = createResidentRoutes({
    service: createResidentService({
      store: {},
      segments: { bootstrap: async () => { const error = new Error('bad'); error.code = 'cwd-invalid'; throw error } },
    }),
  }).find((route) => route.path === RESIDENT_ROUTES.session)
  assert.equal((await badCwd.fetch(new Request('http://host/api/resident/session', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  }))).status, 400)

  const bare = createResidentRoutes({ service: createResidentService({ store: {} }) })
    .find((route) => route.path === RESIDENT_ROUTES.session)
  const unavailable = await bare.fetch(new Request('http://host/api/resident/session', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  }))
  assert.equal(unavailable.status, 503)
  assert.equal((await unavailable.json()).code, 'session-unavailable')

  const noWorkspace = createResidentRoutes({
    service: createResidentService({
      store: {},
      segments: { bootstrap: async () => { const error = new Error('no registry'); error.code = 'workspace-unavailable'; throw error } },
    }),
  }).find((route) => route.path === RESIDENT_ROUTES.session)
  const workspaceFailure = await noWorkspace.fetch(new Request('http://host/api/resident/session', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  }))
  assert.equal(workspaceFailure.status, 503)
  assert.equal((await workspaceFailure.json()).code, 'workspace-unavailable')
})

/**
 * A bootstrap host: no workspace, no archive, no seed.
 * @param {{root: string, prior?: Record<string, any>, selection?: Record<string, any>}} options - host pieces.
 * @returns {{segments: any, calls: any[], counts: Record<string, number>}} harness.
 */
function bootstrapHarness(options) {
  const calls = []
  const counts = { archive: 0, attach: 0, inject: 0, mount: 0, create: 0, workspace: 0 }
  const workspace = {
    sessionIds: options.workspaceSessionIds ?? [],
    attachSession: async () => {
      if (options.attachFails === true) throw new Error('cwd mismatch')
      counts.attach += 1
    },
  }
  const segments = createResidentSegments({
    epochs: { archive: async () => { counts.archive += 1; return fakeEpoch() } },
    store: { listTasks: async () => { throw new Error('bootstrap must not read the ledger') } },
    agents: () => ({
      get: () => options.prior,
      create: async (request) => {
        counts.create += 1
        calls.push(request)
        await request.setup({})
        return {
          agent: {
            id: 's-created',
            session: { id: 's-created' },
            inject: () => { counts.inject += 1 },
          },
          dispose: async () => {},
        }
      },
    }),
    agentPresets: () => ({
      presetForSession: (session) => session?.agentPreset,
      mount: async () => { counts.mount += 1 },
    }),
    agentDefaultModel: () => ({ currentSelection: () => options.selection ?? { provider: 'deepseek', model: 'chat' } }),
    workspaces: () => ({ list: () => [{ path: options.root, attachSession: async () => { counts.attach += 1 } }] }),
    workspaceRegistry: options.workspaceRegistry === undefined
      ? () => ({
          resolveByPath: async () => (options.newWorkspace === true ? undefined : workspace),
          create: async (cwd) => {
            counts.workspace += 1
            calls.push({ workspaceCwd: cwd })
            return workspace
          },
        })
      : options.workspaceRegistry,
    loadUserMessage: () => (input) => { counts.inject += 1; return input },
    residentDir: options.root,
  })
  return { segments, calls, counts }
}

test('bootstrap reuses a resident session without creating or archiving one', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'resident-bootstrap-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const prior = { session: { id: 's-prior', header: { cwd: root }, agentPreset: 'resident' } }
  const { segments, counts } = bootstrapHarness({ root, prior })
  const result = await segments.bootstrap({ sessionId: 's-prior' })
  assert.deepEqual(result, { sessionId: 's-prior', created: false, cwd: root })
  assert.deepEqual(counts, { archive: 0, attach: 1, inject: 0, mount: 0, create: 0, workspace: 0 })
})

test('bootstrap creates one session for concurrent clicks, attaches it and never seeds', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'resident-bootstrap-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const { segments, calls, counts } = bootstrapHarness({ root })
  const first = segments.bootstrap({ cwd: root })
  const second = segments.bootstrap({ cwd: root })
  const [left, right] = await Promise.all([first, second])
  assert.deepEqual(left, { sessionId: 's-created', created: true, cwd: root })
  assert.equal(right, left)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].meta.agentPreset, 'resident')
  assert.equal(calls[0].meta.cwd, root)
  assert.equal(calls[0].agentOptions.provider, 'deepseek')
  assert.match(String(calls[0].sessionId), /^session-[0-9a-f-]{36}$/u)
  assert.deepEqual(counts, { archive: 0, attach: 1, inject: 0, mount: 1, create: 1, workspace: 0 })
})

test('bootstrap replaces a resident session whose cwd is gone', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'resident-bootstrap-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const prior = {
    session: {
      id: 's-prior',
      header: { cwd: path.join(root, 'gone') },
      agentPreset: 'resident',
    },
  }
  const { segments, counts } = bootstrapHarness({ root, prior })
  const result = await segments.bootstrap({ sessionId: 's-prior', cwd: path.join(root, 'gone') })
  assert.deepEqual(result, { sessionId: 's-created', created: true, cwd: root })
  assert.equal(counts.create, 1)
  assert.equal(counts.attach, 1)
})

test('bootstrap skips attach when the workspace already lists the session', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'resident-bootstrap-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const prior = { session: { id: 's-prior', header: { cwd: root }, agentPreset: 'resident' } }
  const { segments, counts } = bootstrapHarness({ root, prior, workspaceSessionIds: ['s-prior'] })
  const result = await segments.bootstrap({ sessionId: 's-prior' })
  assert.equal(result.sessionId, 's-prior')
  assert.equal(counts.attach, 0)
})

test('bootstrap reports a readable error when attach fails', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'resident-bootstrap-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const prior = { session: { id: 's-prior', header: { cwd: root }, agentPreset: 'resident' } }
  const { segments } = bootstrapHarness({ root, prior, attachFails: true })
  await assert.rejects(segments.bootstrap({ sessionId: 's-prior' }), { code: 'workspace-attach-failed' })
})

test('bootstrap attaches a persisted resident session that is not loaded', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'resident-bootstrap-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const { segments, counts } = bootstrapHarness({ root })
  const result = await segments.bootstrap({ sessionId: 's-old', cwd: root })
  assert.deepEqual(result, { sessionId: 's-old', created: false, cwd: root })
  assert.equal(counts.create, 0)
  assert.equal(counts.attach, 1)
})

test('bootstrap creates a new session for a legacy id without a cwd', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'resident-bootstrap-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const { segments, counts } = bootstrapHarness({ root })
  const result = await segments.bootstrap({ sessionId: 's-legacy' })
  assert.deepEqual(result, { sessionId: 's-created', created: true, cwd: root })
  assert.equal(counts.create, 1)
})

test('bootstrap creates the missing workspace before attaching the session', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'resident-bootstrap-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const { segments, calls, counts } = bootstrapHarness({ root, newWorkspace: true })
  const result = await segments.bootstrap({ cwd: root })
  assert.equal(result.sessionId, 's-created')
  assert.equal(counts.workspace, 1)
  assert.equal(counts.attach, 1)
  assert.deepEqual(calls.find((call) => call.workspaceCwd !== undefined), { workspaceCwd: root })
})

test('bootstrap fails readably without a workspace registry', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'resident-bootstrap-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const { segments } = bootstrapHarness({ root, workspaceRegistry: () => undefined })
  await assert.rejects(
    () => segments.bootstrap({ cwd: root }),
    (error) => error.code === 'workspace-unavailable',
  )
})

test('bootstrap rejects an invalid cwd and a host without a default model', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'resident-bootstrap-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const { segments } = bootstrapHarness({ root })
  await assert.rejects(
    () => segments.bootstrap({ cwd: 'relative' }),
    (error) => error.code === 'cwd-invalid',
  )
  await assert.rejects(
    () => segments.bootstrap({ cwd: path.join(root, 'missing') }),
    (error) => error.code === 'cwd-invalid',
  )
  const reuse = bootstrapHarness({
    root,
    prior: { session: { id: 's-prior', header: { cwd: root }, agentPreset: 'resident' } },
  })
  const reused = await reuse.segments.bootstrap({ sessionId: 's-prior', cwd: 'relative' })
  assert.equal(reused.sessionId, 's-prior')
  const noModel = bootstrapHarness({ root, selection: {} })
  await assert.rejects(
    () => noModel.segments.bootstrap({ cwd: root }),
    (error) => error.code === 'model-unavailable',
  )
})

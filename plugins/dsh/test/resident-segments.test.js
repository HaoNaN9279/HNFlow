/**
 * Segment switching: archive the displayed segment, create the successor and
 * seed it with the previous summary and the open tasks.
 */

import assert from 'node:assert/strict'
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

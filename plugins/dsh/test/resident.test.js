/**
 * The resident P0 surface: the ledger, the reply path and the Fetch routes.
 *
 * The ledger is exercised through the real file store in a temporary directory;
 * the routes take plain `Request` objects, so no HTTP server is involved.
 */

import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { apply } from '../index.js'
import { createUserMessage } from '../capability/lib/messages.js'
import { createResidentDispatch } from '../lib/resident/dispatch.js'
import { createResidentRoutes, RESIDENT_ROUTES } from '../lib/resident/routes.js'
import { createResidentService } from '../lib/resident/service.js'
import { createResidentStore, parseLedger } from '../lib/resident/store.js'
import { createResidentWake } from '../lib/resident/wake.js'

/**
 * Create a temporary resident root and a clock that advances one second.
 * @param {import('node:test').TestContext} t - test context.
 * @returns {{root: string, now: () => string}} wiring.
 */
async function temporaryRoot(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dsh-resident-'))
  t.after(async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        await rm(root, { recursive: true, force: true })
        return
      } catch (error) {
        if (attempt === 4) throw error
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
    }
  })
  let tick = 0
  return {
    root,
    now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++)).toISOString(),
  }
}

/**
 * The harness package is not exposed to plugins in packaged builds; the local
 * factory must still produce the branded message shape dispatch expects.
 */
test('the resident message factory is local and immutable', () => {
  const message = createUserMessage({ content: [{ type: 'text', text: 'brief' }], source: { kind: 'user' } })
  assert.equal(message.role, 'user')
  assert.equal(typeof message.id, 'string')
  assert.equal(message.content[0].text, 'brief')
  assert.equal(Object.isFrozen(message), true)
})

/**
 * Find one route.
 * @param {Record<string, any>[]} routes - routes.
 * @param {string} routePath - path.
 * @returns {Record<string, any>} route.
 */
function route(routes, routePath) {
  const found = routes.find((entry) => entry.path === routePath)
  assert.notEqual(found, undefined, `no route ${routePath}`)
  return found
}

/**
 * Run one GET route.
 * @param {Record<string, any>} entry - route.
 * @param {string} url - URL.
 * @returns {Promise<{status: number, body: Record<string, any>}>} response.
 */
async function get(entry, url) {
  const response = await entry.fetch(new Request(url))
  return { status: response.status, body: await response.json() }
}

/**
 * Run one POST route.
 * @param {Record<string, any>} entry - route.
 * @param {Record<string, any>} body - body.
 * @returns {Promise<{status: number, body: Record<string, any>}>} response.
 */
async function post(entry, body) {
  const response = await entry.fetch(
    new Request(`http://host${entry.path}`, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json' },
    }),
  )
  return { status: response.status, body: await response.json() }
}

test('the ledger allocates ordered ids and lists the latest activity first', async (t) => {
  const { root, now } = await temporaryRoot(t)
  const store = createResidentStore({ root, now })
  await store.open()
  const first = await store.createTask({ title: 'first', brief: 'one', cwd: '/p' })
  const second = await store.createTask({ title: 'second', brief: 'two' })
  assert.equal(first.id, 'RT-0001')
  assert.equal(second.id, 'RT-0002')
  assert.equal(first.status, 'queued')
  assert.equal(second.preset, 'hnflow')
  await store.updateTask(first.id, { status: 'running' })
  const tasks = await store.listTasks()
  assert.deepEqual(tasks.map((task) => task.id), ['RT-0001', 'RT-0002'])
  assert.equal(tasks[0].status, 'running')
})

test('a reply is stored, marks the card unread, and reports whether it woke the resident', async (t) => {
  const { root, now } = await temporaryRoot(t)
  const store = createResidentStore({ root, now })
  await store.open()
  const created = await store.createTask({ title: 'reply me' })
  /** @type {Record<string, any>[]} */
  const wakes = []
  const service = createResidentService({
    store,
    wake: async (input) => {
      wakes.push(input)
      return false
    },
  })
  const result = await service.reply(created.id, 'please continue')
  assert.equal(result.woke, false)
  assert.equal(result.task.unread, true)
  assert.equal(result.task.lastEvent.kind, 'reply')
  assert.equal(result.task.lastEvent.text, 'please continue')
  assert.equal(wakes.length, 1)
  const stored = await store.getTask(created.id)
  assert.equal(stored.events.length, 1)
})

test('a failed wake keeps the reply on the card', async (t) => {
  const { root, now } = await temporaryRoot(t)
  const store = createResidentStore({ root, now })
  await store.open()
  const created = await store.createTask({ title: 'wake failure' })
  const service = createResidentService({
    store,
    wake: async () => {
      throw new Error('no idle session')
    },
  })
  const result = await service.reply(created.id, 'still here?')
  assert.equal(result.woke, false)
  assert.equal(result.task.unread, true)
  const stored = await store.getTask(created.id)
  assert.equal(stored.lastEvent.text, 'still here?')
})

test('the ledger rejects unknown statuses and oversized briefs', async (t) => {
  const { root, now } = await temporaryRoot(t)
  const store = createResidentStore({ root, now })
  await store.open()
  await assert.rejects(store.createTask({ title: 'too long', brief: 'x'.repeat(2001) }), (error) => error.code === 'brief-too-long')
  const created = await store.createTask({ title: 'valid' })
  await assert.rejects(store.updateTask(created.id, { status: 'paused' }), (error) => error.code === 'status-invalid')
  await assert.rejects(store.reply('RT-9999', 'x'), (error) => error.code === 'task-missing')
})

test('a report is clamped to the card budget', async (t) => {
  const { root, now } = await temporaryRoot(t)
  const store = createResidentStore({ root, now })
  await store.open()
  const created = await store.createTask({ title: 'report' })
  const updated = await store.updateTask(created.id, { report: '1\n2\n3\n4\n5\n6\n7' })
  assert.equal(updated.report, '1\n2\n3\n4\n5')
})

test('a ledger whose next counter lags behind still allocates a fresh id', async (t) => {
  const { root, now } = await temporaryRoot(t)
  const store = createResidentStore({ root, now })
  await store.open()
  await store.createTask({ title: 'first' })
  const file = path.join(root, 'tasks.json')
  const ledger = JSON.parse(await readFile(file, 'utf8'))
  ledger.next = 1
  await writeFile(file, JSON.stringify(ledger))
  const reopened = createResidentStore({ root, now })
  await reopened.open()
  const second = await reopened.createTask({ title: 'second' })
  assert.equal(second.id, 'RT-0002')
  assert.deepEqual((await reopened.listTasks()).map((task) => task.title), ['second', 'first'])
})

test('a future ledger version and a task without events are rejected', async () => {
  assert.throws(() => parseLedger({ version: 9, next: 1, tasks: {} }), (error) => error.code === 'ledger-invalid')
  assert.throws(
    () => parseLedger({ version: 1, next: 1, tasks: { 'RT-0001': { status: 'queued' } } }),
    (error) => error.code === 'ledger-invalid',
  )
  const legacy = parseLedger({
    version: 1,
    next: 2,
    tasks: {
      'RT-0001': {
        title: 'legacy',
        brief: 'x',
        status: 'queued',
        cwd: 'D:\\workspace\\HNFlow',
        events: [],
      },
    },
  })
  assert.equal(legacy.tasks['RT-0001'].scope, 'system')
  assert.equal(legacy.tasks['RT-0001'].agent, 'athena')
})

test('the routes expose the ledger, validate ids and map a missing task to 404', async (t) => {
  const { root, now } = await temporaryRoot(t)
  const store = createResidentStore({ root, now })
  await store.open()
  const service = createResidentService({ store })
  const routes = createResidentRoutes({ service })
  assert.deepEqual(
    routes.map((entry) => entry.path),
    [
      RESIDENT_ROUTES.tasks,
      RESIDENT_ROUTES.task,
      RESIDENT_ROUTES.reply,
      RESIDENT_ROUTES.config,
      RESIDENT_ROUTES.session,
      RESIDENT_ROUTES.threads,
      RESIDENT_ROUTES.thread,
      RESIDENT_ROUTES.threadHandoff,
      RESIDENT_ROUTES.threadRoute,
    ],
  )
  for (const entry of routes) {
    assert.equal(entry.requestBody, 'buffered')
    assert.ok(Array.isArray(entry.methods))
  }
  const created = await service.createTask({ title: 'route me', brief: 'brief' })
  const listed = await get(route(routes, RESIDENT_ROUTES.tasks), `http://host${RESIDENT_ROUTES.tasks}`)
  assert.equal(listed.status, 200)
  assert.equal(listed.body.tasks.length, 1)
  const one = await get(route(routes, RESIDENT_ROUTES.task), `http://host${RESIDENT_ROUTES.task}?id=${created.id}`)
  assert.equal(one.status, 200)
  assert.equal(one.body.task.id, created.id)
  const missingId = await get(route(routes, RESIDENT_ROUTES.task), `http://host${RESIDENT_ROUTES.task}`)
  assert.equal(missingId.status, 400)
  const unknown = await get(route(routes, RESIDENT_ROUTES.task), `http://host${RESIDENT_ROUTES.task}?id=RT-9999`)
  assert.equal(unknown.status, 404)
  assert.equal(unknown.body.code, 'task-missing')
  const spaced = await get(route(routes, RESIDENT_ROUTES.task), `http://host${RESIDENT_ROUTES.task}?id=%20${created.id}%20`)
  assert.equal(spaced.status, 200)
  const unknownReply = await post(route(routes, RESIDENT_ROUTES.reply), { taskId: 'RT-9999', text: 'x' })
  assert.equal(unknownReply.status, 404)
  const missingText = await post(route(routes, RESIDENT_ROUTES.reply), { taskId: created.id })
  assert.equal(missingText.status, 400)
  assert.equal(missingText.body.code, 'field-required')
  const notJson = await route(routes, RESIDENT_ROUTES.reply).fetch(
    new Request('http://host/api/resident/reply', { method: 'POST', body: 'not json' }),
  )
  assert.equal(notJson.status, 400)
  assert.equal((await notJson.json()).code, 'invalid-json')
  const replied = await post(route(routes, RESIDENT_ROUTES.reply), { taskId: created.id, text: 'go' })
  assert.equal(replied.status, 200)
  assert.equal(replied.body.woke, false)
  assert.equal(replied.body.wakeReason, 'no-wake')
  assert.equal(replied.body.task.unread, true)
  const badSession = await post(route(routes, RESIDENT_ROUTES.reply), { taskId: created.id, text: 'go', sessionId: 7 })
  assert.equal(badSession.status, 400)
  assert.equal(badSession.body.code, 'field-required')
  /** @type {Record<string, any>[]} */
  const captured = []
  const wakingService = createResidentService({
    store,
    wake: async (input) => { captured.push(input); return { woke: true } },
  })
  const wakingRoutes = createResidentRoutes({ service: wakingService })
  const woken = await post(route(wakingRoutes, RESIDENT_ROUTES.reply), { taskId: created.id, text: 'go', sessionId: 'resident-1' })
  assert.equal(woken.status, 200)
  assert.equal(woken.body.woke, true)
  assert.equal(woken.body.wakeReason, null)
  assert.equal(captured[0].sessionId, 'resident-1')
})

test('the wake seam follows up on an idle agent and degrades without one', async () => {
  /** @type {Record<string, any>[]} */
  const followed = []
  const wake = createResidentWake({
    agents: {
      get(id) {
        return id === 'resident-1'
          ? { session: { id }, followup(message) { followed.push(message) } }
          : id === 'worker-1' ? { session: { id }, followup(message) { followed.push(message) } } : undefined
      },
    },
    isWakeTarget: (agent) => agent.session.id === 'resident-1',
    loadUserMessage: () => ({ content, source }) => ({ content, source }),
  })
  const missedSession = await wake({ task: { id: 'RT-0001' }, text: 'go' })
  assert.deepEqual(missedSession, { woke: false, reason: 'no-session' })
  const missedAgent = await wake({ task: { id: 'RT-0001' }, text: 'go', sessionId: 'other' })
  assert.deepEqual(missedAgent, { woke: false, reason: 'no-agent' })
  const missedPreset = await wake({ task: { id: 'RT-0001' }, text: 'go', sessionId: 'worker-1' })
  assert.deepEqual(missedPreset, { woke: false, reason: 'not-resident' })
  const woke = await wake({ task: { id: 'RT-0001' }, text: 'go', sessionId: 'resident-1' })
  assert.deepEqual(woke, { woke: true, reason: null })
  assert.equal(followed.length, 1)
  assert.equal(followed[0].source.kind, 'user')
  assert.match(followed[0].content[0].text, /RT-0001.*go/u)
})

test('a reply passes the resident session to the wake seam and exposes its reason', async (t) => {
  const { root, now } = await temporaryRoot(t)
  const store = createResidentStore({ root, now })
  await store.open()
  const created = await store.createTask({ title: 'session wake' })
  /** @type {Record<string, any>[]} */
  const wakes = []
  const service = createResidentService({
    store,
    wake: async (input) => {
      wakes.push(input)
      return { woke: true }
    },
  })
  const result = await service.reply(created.id, 'go', { sessionId: 'resident-1' })
  assert.equal(result.woke, true)
  assert.equal(result.wakeReason, null)
  assert.equal(wakes[0].sessionId, 'resident-1')
  assert.equal(wakes[0].task.id, created.id)
})

/**
 * Wait until a condition holds.
 * @param {() => boolean | Promise<boolean>} check - condition.
 * @returns {Promise<void>} resolves when true.
 */
async function waitFor(check) {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (await check()) return
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  assert.fail('condition did not settle')
}

/**
 * Fake workspace registry.
 * @param {Record<string, any>[]} workspaces - initial workspaces.
 * @returns {Record<string, any>} registry.
 */
function fakeWorkspaceRegistry(workspaces) {
  const created = []
  return {
    created,
    async list() { return workspaces },
    async create(path) {
      created.push(path)
      const workspace = { id: `ws-${workspaces.length + 1}`, path, sessionIds: [], attachSession: async (id) => { workspace.sessionIds.push(id) } }
      workspaces.push(workspace)
      return workspace
    },
  }
}

/**
 * Build a fake Agent runtime with a session event bus.
 * @param {{workspaces?: Record<string, any>[]}} [options] - wiring.
 * @returns {Record<string, any>} runtime.
 */
function fakeRuntime(options = {}) {
  const workspaces = (options.workspaces ?? []).map((source) => {
    const workspace = { ...source, sessionIds: Array.isArray(source.sessionIds) ? [...source.sessionIds] : [] }
    if (typeof source.attachSession === 'function') workspace.attachSession = source.attachSession.bind(workspace)
    else workspace.attachSession = async (id) => { workspace.sessionIds.push(id) }
    return workspace
  })
  const workspaceRegistry = fakeWorkspaceRegistry(workspaces)
  const listeners = new Set()
  const agents = new Map()
  const created = []
  let next = 0

  /**
   * Create one fake session.
   * @param {string} id - session id.
   * @param {string} cwd - session cwd.
   * @param {string} preset - preset.
   * @returns {Record<string, any>} session.
   */
  function sessionFor(id, cwd, preset) {
    let seq = 0
    const events = []
    const session = {
      id,
      header: { cwd, agentPreset: preset },
      get seq() { return seq },
      append(type, data) {
        const event = { seq: ++seq, type, data }
        events.push(event)
        for (const listener of listeners) listener(session, event)
        return event
      },
      ownEvents() { return events.slice() },
      snapshotEvents() { return events.slice() },
    }
    return session
  }

  const runtime = {
    workspaceRegistry,
    workspaces,
    created,
    agents: {
      get(id) { return agents.get(id) },
      async create(spec) {
        next += 1
        const id = `w-${next}`
        const session = sessionFor(id, spec.meta.cwd, spec.meta.agentPreset)
        const agent = {
          id,
          session,
          followups: [],
          cancelled: [],
          followup(message) { agent.followups.push(message); session.append('user/message', { message }) },
          cancel(cause) { agent.cancelled.push(cause) },
        }
        agents.set(id, agent)
        const record = { spec, agent, disposed: false }
        created.push(record)
        return { agent, dispose: async () => { record.disposed = true } }
      },
    },
    presets: { mount: async () => {} },
    defaults: { currentSelection: () => ({ provider: 'test', model: 'test-model' }) },
    subscribe(handler) {
      listeners.add(handler)
      return () => listeners.delete(handler)
    },
    emit(target, type, data) {
      const agent = typeof target === 'string' ? agents.get(target) : target
      assert.notEqual(agent, undefined)
      return agent.session.append(type, data)
    },
    complete(target, text) {
      const agent = typeof target === 'string' ? agents.get(target) : target
      runtime.emit(agent, 'turn/start', { turn: 1 })
      if (text !== undefined) {
        runtime.emit(agent, 'assistant/message', {
          turn: 1,
          step: 1,
          message: { content: [{ type: 'text', text }] },
        })
      }
      runtime.emit(agent, 'turn/end', { turn: 1, reason: { kind: 'completed' } })
    },
    sessionTitle: {
      async rename(_session, title) { runtime.renames.push(title) },
    },
    renames: [],
  }
  return runtime
}

/**
 * Build a dispatch seam with controllable agents.
 * @param {import('node:test').TestContext} t - test context.
 * @param {{timeoutMs?: number, runtime?: Record<string, any>, loadUserMessage?: Function, agents?: Record<string, any>}} [options] - wiring.
 * @returns {Promise<{root: string, store: any, service: any, wakes: any[], runtime: any, dispatch: any}>} wiring.
 */
async function dispatchHarness(t, options = {}) {
  const { root } = await temporaryRoot(t)
  const store = createResidentStore({ root })
  await store.open()
  const wakes = []
  const wake = async (input) => {
    wakes.push(input)
    return true
  }
  const runtime = options.runtime ?? fakeRuntime({ workspaces: [{ id: 'ws-1', path: root, sessionIds: [] }] })
  const settingsValue = options.settings ?? { current: () => ({ workspaceDirEffective: root }) }
  const dispatch = createResidentDispatch({
    agents: () => options.agents ?? runtime.agents,
    agentPresets: () => runtime.presets,
    agentDefaultModel: () => runtime.defaults,
    workspaceRegistry: () => runtime.workspaceRegistry,
    settings: () => settingsValue,
    sessionTitle: () => runtime.sessionTitle,
    selectInitialAgent: options.selectInitialAgent,
    loadUserMessage: options.loadUserMessage ?? (async () => (input) => input),
    subscribe: (handler) => runtime.subscribe(handler),
    store,
    wake,
    timeoutMs: options.timeoutMs ?? 5_000,
  })
  const service = createResidentService({ store, wake, dispatch, settings: settingsValue })
  t.after(async () => { await dispatch.close(); await new Promise((resolve) => setTimeout(resolve, 50)) })
  return { root, store, service, wakes, runtime, dispatch }
}

test('dispatch creates a workspace worker, sends the brief, and settles its report', async (t) => {
  const { root, store, service, wakes, runtime } = await dispatchHarness(t)
  const task = await service.createTask({ title: 'ok', brief: 'do it', cwd: root })
  const running = await service.dispatch(task.id, { sessionId: 's-res' })
  const { spec, agent } = runtime.created[0]
  assert.equal(running.status, 'running')
  assert.equal(running.worker.sessionId, agent.id)
  assert.equal(running.worker.workspaceId, 'ws-1')
  assert.match(spec.sessionId, /^session-/u)
  assert.equal(spec.meta.cwd, root)
  assert.equal(spec.meta.agentPreset, 'hnflow')
  assert.equal(agent.session.header.cwd, root)
  assert.deepEqual(runtime.workspaces[0].sessionIds, [agent.id])
  assert.match(agent.followups[0].content[0].text, /RT-0001/u)
  runtime.complete(agent, 'one\ntwo')
  await waitFor(async () => (await store.getTask(task.id)).status === 'done' && wakes.length === 1)
  assert.equal(wakes.length, 1, 'a successful worker must wake the resident')
  assert.equal(wakes[0].task.id, task.id)
  const done = await store.getTask(task.id)
  assert.equal(done.chat.lastAssistant, 'one\ntwo')
  assert.equal(done.progress.phase, 'idle')
  assert.equal(done.worker.running, false)
  assert.equal(done.pendingApproval, false)
})

test('dispatch registers a workspace when the cwd has none', async (t) => {
  const runtime = fakeRuntime({ workspaces: [] })
  const { root, store, service } = await dispatchHarness(t, { runtime })
  const task = await service.createTask({ title: 'new ws', brief: 'go', cwd: root })
  const running = await service.dispatch(task.id, { sessionId: 's-res' })
  assert.equal(runtime.workspaceRegistry.created[0], root)
  assert.equal(running.worker.workspaceId, 'ws-1')
  runtime.complete(runtime.created[0].agent, 'ok')
  await waitFor(async () => (await store.getTask(task.id)).status === 'done')
})

test('dispatch disposes a worker whose attach fails and keeps the task queued', async (t) => {
  const runtime = fakeRuntime({ workspaces: [] })
  const { root, store, service } = await dispatchHarness(t, { runtime })
  runtime.workspaceRegistry.list = async () => [{
    id: 'ws-1',
    path: root,
    sessionIds: [],
    attachSession: async () => { throw new Error('attach denied') },
  }]
  const task = await service.createTask({ title: 'attach', brief: 'x', cwd: root })
  await assert.rejects(
    service.dispatch(task.id, { sessionId: 's-res' }),
    (error) => error.code === 'workspace-attach-failed',
  )
  assert.equal((await store.getTask(task.id)).status, 'queued')
  assert.equal(runtime.created[0].disposed, true)
})

test('dispatch pauses the timeout while an approval is open', async (t) => {
  const { root, store, service, runtime } = await dispatchHarness(t, { timeoutMs: 80 })
  const task = await service.createTask({ title: 'ask', brief: 'go', cwd: root })
  await service.dispatch(task.id, { sessionId: 's-res' })
  const { agent } = runtime.created[0]
  runtime.emit(agent, 'turn/start', { turn: 1 })
  runtime.emit(agent, 'approval/asked', { id: 'a-1', toolName: 'bash' })
  await waitFor(async () => (await store.getTask(task.id)).pendingApproval === true)
  await new Promise((resolve) => setTimeout(resolve, 120))
  assert.equal((await store.getTask(task.id)).status, 'running')
  runtime.emit(agent, 'approval/decided', { id: 'a-1', outcome: 'allowed-once' })
  runtime.emit(agent, 'assistant/message', {
    turn: 1,
    step: 1,
    message: { content: [{ type: 'text', text: 'approved' }] },
  })
  runtime.emit(agent, 'turn/end', { turn: 1, reason: { kind: 'completed' } })
  await waitFor(async () => (await store.getTask(task.id)).status === 'done')
  assert.equal((await store.getTask(task.id)).pendingApproval, false)
})

test('dispatch caps concurrency and cancel releases the slot', async (t) => {
  const { root, store, service, runtime, wakes } = await dispatchHarness(t)
  const tasks = []
  for (let index = 0; index < 4; index += 1) {
    tasks.push(await service.createTask({ title: `t${index}`, brief: 'work', cwd: root }))
  }
  for (let index = 0; index < 3; index += 1) {
    await service.dispatch(tasks[index].id, { sessionId: 's-res' })
  }
  await assert.rejects(
    service.dispatch(tasks[3].id, { sessionId: 's-res' }),
    (error) => error.code === 'too-many-running',
  )
  const first = runtime.created[0].agent
  await service.cancel(tasks[0].id)
  assert.equal((await store.getTask(tasks[0].id)).status, 'cancelled')
  assert.deepEqual(first.cancelled[0], { kind: 'user' })
  assert.equal(wakes.length, 0)
  await assert.rejects(
    async () => service.cancel(tasks[0].id),
    (error) => error.code === 'task-not-cancellable',
  )
  await service.dispatch(tasks[3].id, { sessionId: 's-res' })
  assert.equal((await store.getTask(tasks[3].id)).status, 'running')
})

test('a worker that never ends times out, cancels, and wakes the resident', async (t) => {
  const { root, store, service, wakes, runtime } = await dispatchHarness(t, { timeoutMs: 50 })
  const task = await service.createTask({ title: 'slow', brief: 'wait', cwd: root })
  await service.dispatch(task.id, { sessionId: 's-res' })
  const { agent } = runtime.created[0]
  await waitFor(async () => (await store.getTask(task.id)).status === 'blocked' && wakes.length === 1)
  assert.match(wakes[0].text, /timed out/u)
  assert.deepEqual(agent.cancelled[0], { kind: 'parent' })
  const blocked = await store.getTask(task.id)
  assert.match(blocked.chat.lastAssistant, /timed out/u)
  assert.equal(blocked.progress.phase, 'idle')
})

test('open resumes a live worker whose brief turn already ended', async (t) => {
  const runtime = fakeRuntime({ workspaces: [] })
  const { root, store, service } = await dispatchHarness(t, { runtime })
  const task = await service.createTask({ title: 'live', brief: 'x', cwd: root })
  const { agent } = await runtime.agents.create({ meta: { cwd: root, agentPreset: 'hnflow' } })
  runtime.complete(agent, 'resumed')
  await store.updateTask(task.id, {
    status: 'running',
    worker: { sessionId: agent.id, dispatchedAt: new Date().toISOString(), briefSeq: 0 },
  })
  await service.open()
  await waitFor(async () => (await store.getTask(task.id)).status === 'done')
  assert.equal((await store.getTask(task.id)).chat.lastAssistant, 'resumed')
})

test('open leaves a recovered worker paused while its approval is pending', async (t) => {
  const { root, store, service, runtime, dispatch } = await dispatchHarness(t, { timeoutMs: 60 })
  const task = await service.createTask({ title: 'recover-approval', brief: 'x', cwd: root })
  await service.dispatch(task.id, { sessionId: 's-res' })
  const { agent } = runtime.created[0]
  runtime.emit(agent, 'approval/asked', { id: 'a-1', toolName: 'bash' })
  await waitFor(async () => (await store.getTask(task.id)).pendingApproval === true)
  const running = await store.getTask(task.id)
  await store.updateTask(task.id, {
    worker: { ...running.worker, dispatchedAt: new Date(Date.now() - 120).toISOString() },
  })
  await dispatch.close()
  assert.equal(await dispatch.recover(), 1)
  runtime.emit(agent, 'approval/decided', { id: 'a-1', outcome: 'allowed-once' })
  await new Promise((resolve) => setTimeout(resolve, 15))
  assert.equal((await store.getTask(task.id)).status, 'running')
  runtime.complete(agent, 'approved')
  await waitFor(async () => (await store.getTask(task.id)).status === 'done')
})

test('a settled task is not overwritten by a late worker turn end', async (t) => {
  const { root, store, service, runtime } = await dispatchHarness(t)
  const task = await service.createTask({ title: 'settled', brief: 'x', cwd: root })
  await service.dispatch(task.id, { sessionId: 's-res' })
  const { agent } = runtime.created[0]
  await store.updateTask(task.id, { status: 'done', report: 'human verdict' })
  const before = (await store.getTask(task.id)).events.length
  runtime.complete(agent, 'worker text')
  await new Promise((resolve) => setTimeout(resolve, 15))
  const settled = await store.getTask(task.id)
  assert.equal(settled.status, 'done')
  assert.equal(settled.report, 'human verdict')
  assert.equal(settled.events.length, before)
})

test('open marks a worker left running by a previous process as interrupted', async (t) => {
  const { store, service } = await dispatchHarness(t)
  const task = await service.createTask({ title: 'stale', brief: 'x' })
  await store.updateTask(task.id, { status: 'running', worker: { sessionId: 'w-9' } })
  await service.open()
  const recovered = await store.getTask(task.id)
  assert.equal(recovered.status, 'blocked')
  assert.equal(recovered.unread, true)
  assert.equal(recovered.events.at(-1).kind, 'interrupted')
})

test('dispatch reports a missing Agent registry and keeps the task queued', async (t) => {
  const { root } = await temporaryRoot(t)
  const store = createResidentStore({ root })
  await store.open()
  const dispatch = createResidentDispatch({
    agents: () => ({}),
    settings: () => ({ current: () => ({ workspaceDirEffective: root }) }),
    store,
  })
  const service = createResidentService({ store, dispatch })
  const task = await service.createTask({ title: 'queued', brief: 'x', cwd: root })
  await assert.rejects(
    async () => service.dispatch(task.id, { sessionId: 's-res' }),
    (error) => error.code === 'agents-unavailable',
  )
  assert.equal((await store.getTask(task.id)).status, 'queued')
})

test('dispatch reports a brief failure without leaving a running worker', async (t) => {
  const { root, store, service, wakes } = await dispatchHarness(t, {
    loadUserMessage: async () => { throw new Error('no message factory') },
  })
  const task = await service.createTask({ title: 'brief', brief: 'x', cwd: root })
  await service.dispatch(task.id, { sessionId: 's-res' })
  await waitFor(async () => (await store.getTask(task.id)).status === 'failed')
  assert.equal(wakes.length, 1)
  assert.match((await store.getTask(task.id)).report, /cannot build the brief/u)
})

test('dispatch reports readable errors for a missing seam and an invalid task', async (t) => {
  const { root, service, store } = await dispatchHarness(t)
  const task = await service.createTask({ title: 'queued', brief: 'x', cwd: root })
  const bare = createResidentService({ store })
  await assert.rejects(
    async () => bare.dispatch(task.id, { sessionId: 's-res' }),
    (error) => error.code === 'dispatch-unavailable',
  )
  await service.dispatch(task.id, { sessionId: 's-res' })
  await assert.rejects(
    async () => service.dispatch(task.id, { sessionId: 's-res' }),
    (error) => error.code === 'task-not-dispatchable',
  )
})

test('the resident row provides ctx.resident and registers its nine routes', async (t) => {
  const { root } = await temporaryRoot(t)
  /** @type {Record<string, any>} */
  const services = {}
  /** @type {Record<string, any>[]} */
  const routes = []
  /** @type {Function[]} */
  const effects = []
  const ctx = {
    logger: { warn() {}, info() {}, error() {} },
    provide(name, value) {
      services[name] = value
    },
    inject(_deps, callback) {
      callback({ connection: { fetch: { register(entry) { routes.push(entry) } } } })
    },
    effect(fn) {
      effects.push(fn)
    },
  }
  apply(ctx, { role: 'resident', residentDir: root, zeusWorkspaceDir: path.join(root, 'workspace') })
  assert.notEqual(services.resident, undefined)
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
  assert.equal(effects.length, 1)
  await services.resident.open()
  const created = await services.resident.createTask({ title: 'plugin row' })
  assert.equal(created.id, 'RT-0001')
  assert.equal(services.resident.memory.rootPath(), path.join(root, 'workspace', 'zeus', 'memory'))
  const next = path.join(root, 'other-memory')
  const saved = await services.resident.saveSettings({ memoryDir: next })
  assert.equal(saved.memoryDirEffective, next)
  assert.equal(services.resident.memory.rootPath(), next)
  for (const dispose of effects) await dispose()
})

test('system tasks stay in the configured workspace and standard needs an explicit user choice', async (t) => {
  const { root, service, store, runtime } = await dispatchHarness(t)
  const other = await temporaryRoot(t)
  await assert.rejects(
    async () => service.createTask({ title: 'standard', brief: 'x', preset: 'standard' }),
    (error) => error.code === 'preset-not-allowed',
  )
  await assert.rejects(
    async () => service.createTask({ title: 'outside', brief: 'x', cwd: other.root }),
    (error) => error.code === 'cwd-not-system',
  )
  await assert.rejects(
    async () => service.createTask({ title: 'project', brief: 'x', scope: 'project' }),
    (error) => error.code === 'cwd-missing',
  )
  await assert.rejects(
    async () => service.createTask({ title: 'bad agent', brief: 'x', agent: 'nobody' }),
    (error) => error.code === 'agent-invalid',
  )
  const system = await service.createTask({ title: 'system', brief: 'x' })
  await service.dispatch(system.id, { sessionId: 's-res' })
  assert.equal(runtime.created[0].spec.meta.cwd, root)
  const explicit = await service.createTask({ title: 'standard', brief: 'x', preset: 'standard', presetSource: 'user' })
  await service.dispatch(explicit.id, { sessionId: 's-res' })
  assert.equal((await store.getTask(explicit.id)).status, 'running')
})

test('an ACL grant failure is reported as workspace-acl', async (t) => {
  const { root, store, service, runtime, wakes } = await dispatchHarness(t)
  const other = await temporaryRoot(t)
  runtime.workspaceRegistry.create = async () => {
    throw new Error('sandbox-local: windows-acl workspace grant failed: SetNamedSecurityInfoW failed (Win32 5)')
  }
  const task = await service.createTask({ title: 'acl', brief: 'x', scope: 'project', cwd: other.root })
  await assert.rejects(
    async () => service.dispatch(task.id, { sessionId: 's-res' }),
    (error) => error.code === 'workspace-acl',
  )
  const blocked = await store.getTask(task.id)
  assert.equal(blocked.status, 'blocked')
  assert.equal(blocked.unread, true)
  assert.equal(wakes.length, 1)
  assert.match(wakes[0].text, /RT-0001.*blocked/u)
})

test('an initial agent selection failure is recorded without blocking dispatch', async (t) => {
  const { root, store, service } = await dispatchHarness(t, {
    selectInitialAgent: async () => { throw new Error('projection rejected') },
  })
  const task = await service.createTask({ title: 'fallback', brief: 'x', cwd: root, agent: 'metis' })
  await service.dispatch(task.id, { sessionId: 's-res' })
  const running = await store.getTask(task.id)
  assert.equal(running.status, 'running')
  const fallback = running.events.find((event) => event.kind === 'agent-fallback')
  assert.equal(fallback.kind, 'agent-fallback')
  assert.equal(running.unread, false)
})

test('dispatch titles the worker and selects the requested initial agent', async (t) => {
  const selected = []
  const { root, service, runtime } = await dispatchHarness(t, {
    selectInitialAgent: async (agent, name) => { selected.push([agent.id, name]) },
  })
  const task = await service.createTask({ title: 'fix   the bug', brief: 'x', cwd: root, agent: 'metis' })
  const running = await service.dispatch(task.id, { sessionId: 's-res' })
  assert.equal(runtime.renames[0], 'RT-0001 · fix the bug')
  assert.deepEqual(selected, [[running.worker.sessionId, 'metis']])
})

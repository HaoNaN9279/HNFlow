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
    await rm(root, { recursive: true, force: true })
  })
  let tick = 0
  return {
    root,
    now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++)).toISOString(),
  }
}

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
 * Build a dispatch seam with controllable activations.
 * @param {import('node:test').TestContext} t - test context.
 * @param {{timeoutMs?: number}} [options] - timeout.
 * @returns {Promise<{store: any, service: any, wakes: any[], acts: any[], dispatch: any}>} wiring.
 */
async function dispatchHarness(t, options = {}) {
  const { root, now } = await temporaryRoot(t)
  const store = createResidentStore({ root, now })
  await store.open()
  const wakes = []
  const acts = []
  const wake = async (input) => {
    wakes.push(input)
    return true
  }
  const dispatch = createResidentDispatch({
    subagents: () => ({
      async startActivation(spec) {
        assert.equal(spec.request, undefined, 'activation spec is flat')
        assert.equal(spec.delivery, 'caller')
        assert.equal(spec.maxDepth, 1)
        assert.equal(spec.agentPreset, 'hnflow')
        assert.notEqual(spec.parent, undefined)
        assert.equal(spec.prompt[0].type, 'text')
        /** @type {(value: any) => void} */
        let resolve
        const result = new Promise((settle) => { resolve = settle })
        const record = {
          childId: `s-${acts.length + 1}`,
          result,
          disposed: false,
          resolve,
          async dispose() { record.disposed = true },
        }
        acts.push(record)
        return record
      },
    }),
    store,
    wake,
    timeoutMs: options.timeoutMs ?? 5_000,
  })
  const service = createResidentService({ store, wake, dispatch })
  t.after(async () => { await dispatch.close() })
  return { store, service, wakes, acts, dispatch }
}

test('dispatch runs a worker, settles success silently and wakes on failure', async (t) => {
  const { store, service, wakes, acts } = await dispatchHarness(t)
  const success = await service.createTask({ title: 'ok', brief: 'do it', cwd: '/w' })
  const running = await service.dispatch(success.id, { parent: { id: 's-res' }, sessionId: 's-res' })
  assert.equal(running.status, 'running')
  assert.equal(running.worker.sessionId, 's-1')
  assert.equal(acts[0].childId, 's-1')
  acts[0].resolve({ stopReason: 'completed', output: [{ type: 'text', text: 'one\ntwo' }] })
  await waitFor(async () => (await store.getTask(success.id)).status === 'done')
  assert.equal(wakes.length, 0, 'a successful worker must stay silent')
  const done = await store.getTask(success.id)
  assert.equal(done.chat.lastAssistant, 'one\ntwo', 'the final report survives the settle')
  assert.equal(done.progress.phase, 'idle')
  assert.equal(done.progress.running, false)
  assert.equal(done.worker.running, false)

  const failure = await service.createTask({ title: 'bad', brief: 'fail', cwd: '/w' })
  await service.dispatch(failure.id, { parent: { id: 's-res' }, sessionId: 's-res' })
  acts[1].resolve({ stopReason: 'error', output: [] })
  await waitFor(async () => (await store.getTask(failure.id)).status === 'failed' && wakes.length === 1)
  assert.equal(wakes.length, 1)
  assert.equal(wakes[0].sessionId, 's-res')
  assert.match(wakes[0].text, /failed/u)
})

test('dispatch caps concurrency and cancel frees the slot', async (t) => {
  const { store, service, acts } = await dispatchHarness(t)
  const tasks = []
  for (let index = 0; index < 4; index += 1) {
    tasks.push(await service.createTask({ title: `t${index}`, brief: 'work', cwd: '/w' }))
  }
  for (let index = 0; index < 3; index += 1) {
    await service.dispatch(tasks[index].id, { parent: { id: 's-res' }, sessionId: 's-res' })
  }
  await assert.rejects(
    service.dispatch(tasks[3].id, { parent: { id: 's-res' }, sessionId: 's-res' }),
    (error) => error.code === 'too-many-running',
  )
  await service.cancel(tasks[0].id)
  assert.equal((await store.getTask(tasks[0].id)).status, 'cancelled')
  assert.equal(acts[0].disposed, true)
  await assert.rejects(
    async () => service.cancel(tasks[0].id),
    (error) => error.code === 'task-not-cancellable',
  )
  await service.dispatch(tasks[3].id, { parent: { id: 's-res' }, sessionId: 's-res' })
  assert.equal((await store.getTask(tasks[3].id)).status, 'running')
})

test('a worker that never settles times out and wakes the resident', async (t) => {
  const { store, service, wakes } = await dispatchHarness(t, { timeoutMs: 100 })
  const task = await service.createTask({ title: 'slow', brief: 'wait', cwd: '/w' })
  await service.dispatch(task.id, { parent: { id: 's-res' }, sessionId: 's-res' })
  await waitFor(async () => (await store.getTask(task.id)).status === 'blocked' && wakes.length === 1)
  assert.equal(wakes.length, 1)
  assert.match(wakes[0].text, /timed out/u)
  const blocked = await store.getTask(task.id)
  assert.match(blocked.chat.lastAssistant, /timed out/u)
  assert.equal(blocked.progress.phase, 'idle')
})

test('open marks a worker left running by a previous process as interrupted', async (t) => {
  const { store, service } = await dispatchHarness(t)
  const task = await service.createTask({ title: 'stale', brief: 'x', cwd: '/w' })
  await store.updateTask(task.id, { status: 'running', worker: { sessionId: 's-9' } })
  await service.open()
  const recovered = await store.getTask(task.id)
  assert.equal(recovered.status, 'blocked')
  assert.equal(recovered.unread, true)
  assert.equal(recovered.events.at(-1).kind, 'interrupted')
})

test('dispatch reports a missing host subagent service and keeps the task queued', async (t) => {
  const { root } = await temporaryRoot(t)
  const store = createResidentStore({ root })
  await store.open()
  const dispatch = createResidentDispatch({ subagents: () => ({}), store })
  const service = createResidentService({ store, dispatch })
  const task = await service.createTask({ title: 'queued', brief: 'x', cwd: '/w' })
  await assert.rejects(
    async () => service.dispatch(task.id, { parent: { id: 's-res' }, sessionId: 's-res' }),
    (error) => error.code === 'subagents-unavailable',
  )
  assert.equal((await store.getTask(task.id)).status, 'queued')
})

test('dispatch reports readable errors for a missing seam and an invalid task', async (t) => {
  const { service, store } = await dispatchHarness(t)
  const task = await service.createTask({ title: 'queued', brief: 'x', cwd: '/w' })
  const bare = createResidentService({ store })
  await assert.rejects(
    async () => bare.dispatch(task.id, { parent: { id: 's-res' }, sessionId: 's-res' }),
    (error) => error.code === 'dispatch-unavailable',
  )
  await service.dispatch(task.id, { parent: { id: 's-res' }, sessionId: 's-res' })
  await assert.rejects(
    async () => service.dispatch(task.id, { parent: { id: 's-res' }, sessionId: 's-res' }),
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

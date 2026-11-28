/**
 * The Work Thread ledger, handoff gate and HTTP surface.
 *
 * These tests use the real JSON store in a temporary directory. No DSH or model
 * is involved: a Thread is bookkeeping plus an explicit route rule.
 */

import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { createResidentRoutes, RESIDENT_ROUTES } from '../lib/resident/routes.js'
import { createWorkThreadService } from '../lib/work-thread/service.js'
import { createWorkThreadStore, parseThreadLedger, THREAD_VERSION } from '../lib/work-thread/store.js'
import { createResidentThreadTool } from '../lib/work-thread/tool.js'

/**
 * Temporary ledger root with a deterministic clock.
 * @param {import('node:test').TestContext} t - test context.
 * @returns {Promise<{root: string, now: () => string}>} wiring.
 */
async function temporaryRoot(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dsh-thread-'))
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
 * Build a store and service pair.
 * @param {import('node:test').TestContext} t - test context.
 * @returns {Promise<Record<string, any>>} service.
 */
async function harness(t) {
  const { root, now } = await temporaryRoot(t)
  const store = createWorkThreadStore({ root, now })
  const service = createWorkThreadService({ store })
  await service.open()
  return { service, store }
}

/**
 * One route.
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
 * POST a JSON body.
 * @param {Record<string, any>} entry - route.
 * @param {Record<string, any>} body - body.
 * @returns {Promise<{status: number, body: Record<string, any>}>} response.
 */
async function post(entry, body) {
  const response = await entry.fetch(new Request(`http://host${entry.path}`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  }))
  return { status: response.status, body: await response.json() }
}

test('the thread ledger allocates ids and persists metadata patches', async (t) => {
  const { service } = await harness(t)
  const first = await service.createThread({ goal: 'ship M30a', project: 'HNFlow' })
  const second = await service.createThread({ goal: 'review M30a', activeAgent: 'Metis' })
  assert.equal(first.id, 'WT-0001')
  assert.equal(second.id, 'WT-0002')
  assert.equal(first.activeAgent, 'Athena')
  assert.equal(first.phase, 'design')
  assert.equal(first.mode, 'foreground')

  const patched = await service.updateThread(first.id, { phase: 'implement', taskRef: 'T0047' })
  assert.equal(patched.phase, 'implement')
  assert.equal(patched.taskRef, 'T0047')
  await assert.rejects(
    () => service.updateThread(first.id, { activeAgent: 'Metis' }),
    (error) => error?.code === 'route-required',
  )
})

test('a route only moves after the leaving agent writes a matching handoff', async (t) => {
  const { service } = await harness(t)
  const thread = await service.createThread({ goal: 'design then build' })

  await assert.rejects(
    () => service.route(thread.id, { toAgent: 'Hephaestus', trigger: 'phase' }),
    (error) => error?.code === 'handoff-required',
  )

  const handed = await service.recordHandoff(thread.id, {
    toAgent: 'Hephaestus',
    state: 'plan settled',
    next: 'implement T0047',
    verify: 'node test/run.mjs',
  })
  assert.equal(handed.handoff.fromAgent, 'Athena')

  const routed = await service.route(thread.id, {
    toAgent: 'Hephaestus',
    trigger: 'phase',
    sessionId: 'worker-1',
    phase: 'implement',
  })
  assert.equal(routed.activeAgent, 'Hephaestus')
  assert.equal(routed.activeSessionId, 'worker-1')
  assert.equal(routed.phase, 'implement')
  assert.equal(routed.handoff, null)
  assert.equal(routed.lastHandoff.toAgent, 'Hephaestus')
})

test('stale and mismatched handoffs, unknown triggers and background agents are rejected', async (t) => {
  const { service } = await harness(t)
  const thread = await service.createThread({ goal: 'route rules' })
  await assert.rejects(
    () => service.route(thread.id, { toAgent: 'Metis', trigger: 'teleport' }),
    (error) => error?.code === 'trigger-invalid',
  )
  await assert.rejects(
    () => service.route(thread.id, { toAgent: 'Daedalus', trigger: 'user' }),
    (error) => error?.code === 'agent-background',
  )
  await service.recordHandoff(thread.id, { toAgent: 'Metis', state: 's', next: 'n', verify: 'v' })
  await assert.rejects(
    () => service.route(thread.id, { toAgent: 'Hephaestus', trigger: 'user' }),
    (error) => error?.code === 'handoff-target-mismatch',
  )
  await service.recordHandoff(thread.id, { toAgent: 'Metis', state: 's2', next: 'n2', verify: 'v2' })
  const routed = await service.route(thread.id, { toAgent: 'Metis', trigger: 'user' })
  assert.equal(routed.activeAgent, 'Metis')
  await assert.rejects(
    () => service.route(thread.id, { toAgent: 'Hephaestus', trigger: 'user' }),
    (error) => error?.code === 'handoff-required',
  )

  const untargeted = await service.createThread({ goal: 'handoff without target' })
  await service.recordHandoff(untargeted.id, { state: 's', next: 'n', verify: 'v' })
  await assert.rejects(
    () => service.route(untargeted.id, { toAgent: 'Metis', trigger: 'user' }),
    (error) => error?.code === 'handoff-target-mismatch',
  )

  const phased = await service.createThread({ goal: 'phase gate' })
  await service.recordHandoff(phased.id, { toAgent: 'Metis', state: 's', next: 'n', verify: 'v' })
  await service.updateThread(phased.id, { phase: 'deliver' })
  await assert.rejects(
    () => service.route(phased.id, { toAgent: 'Metis', trigger: 'user' }),
    (error) => error?.code === 'handoff-stale',
  )
  await assert.rejects(
    () => service.route(phased.id, { toAgent: 'Athena', trigger: 'user', phase: 'bogus' }),
    (error) => error?.code === 'phase-invalid',
  )
})

test('the resident_thread tool exposes list, create, handoff and route', async (t) => {
  const { service } = await harness(t)
  const tool = createResidentThreadTool({ service })
  assert.match(await tool.execute({ action: 'agents' }, {}), /Athena/u)
  const created = await tool.execute({ action: 'create', goal: 'tool thread', plan_revision: 12 }, {})
  assert.match(created, /WT-0001/u)
  const detail = await tool.execute({ action: 'get', thread_id: 'WT-0001' }, {})
  assert.match(detail, /plan: 12/u)
  assert.match(
    await tool.execute({
      action: 'update',
      thread_id: 'WT-0001',
      pending_decision: { text: 'ship or hold', options: ['ship', 'hold'] },
    }, {}),
    /WT-0001/u,
  )
  const pending = await service.getThread('WT-0001')
  assert.equal(pending.pendingDecision.text, 'ship or hold')
  assert.deepEqual(pending.pendingDecision.options, ['ship', 'hold'])
  assert.match(await tool.execute({ action: 'handoff', thread_id: 'WT-0001', to_agent: 'Metis', state: 's', next: 'n', verify: 'v' }, {}), /handoff/u)
  assert.match(await tool.execute({ action: 'route', thread_id: 'WT-0001', to_agent: 'Metis', trigger: 'user' }, {}), /Metis/u)
  assert.match(await tool.execute({ action: 'get', thread_id: 'WT-9999' }, {}), /error thread-missing/u)
})

test('the thread routes list, hand off and route over exact paths', async (t) => {
  const { service } = await harness(t)
  const created = await service.createThread({ goal: 'http thread' })
  const routes = createResidentRoutes({ service: { threads: service } })
  assert.equal(routes.length, 9)
  const listed = await route(routes, RESIDENT_ROUTES.threads).fetch(
    new Request(`http://host${RESIDENT_ROUTES.threads}`),
  )
  const listBody = await listed.json()
  assert.equal(listBody.threads[0].id, created.id)

  const handoff = await post(route(routes, RESIDENT_ROUTES.threadHandoff), {
    threadId: created.id,
    toAgent: 'Metis',
    state: 'ready',
    next: 'review',
    verify: 'node test/run.mjs',
  })
  assert.equal(handoff.status, 200)
  const routed = await post(route(routes, RESIDENT_ROUTES.threadRoute), {
    threadId: created.id,
    toAgent: 'Metis',
    trigger: 'user',
    sessionId: 's-metis',
  })
  assert.equal(routed.status, 200)
  assert.equal(routed.body.thread.activeAgent, 'Metis')

  const missing = await post(route(routes, RESIDENT_ROUTES.threadRoute), {
    threadId: 'WT-9999',
    toAgent: 'Metis',
    trigger: 'user',
  })
  assert.equal(missing.status, 404)

  const invalidPhase = await post(route(routes, RESIDENT_ROUTES.threadRoute), {
    threadId: created.id,
    toAgent: 'Athena',
    trigger: 'user',
    phase: 'bogus',
  })
  assert.equal(invalidPhase.status, 400)
  assert.equal(invalidPhase.body.code, 'phase-invalid')
})

test('the ledger rejects unknown versions and invalid ids', async () => {
  assert.equal(parseThreadLedger(null).version, THREAD_VERSION)
  assert.throws(
    () => parseThreadLedger({ version: 99, threads: {} }),
    (error) => error?.code === 'thread-ledger-invalid',
  )
  assert.throws(
    () => parseThreadLedger({ version: 1, threads: { 'bad': { phase: 'design', mode: 'foreground' } } }),
    (error) => error?.code === 'thread-ledger-invalid',
  )
})

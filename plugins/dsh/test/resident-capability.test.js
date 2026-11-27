/**
 * The resident capability map: read-only plan rendering and failure text.
 */

import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { createResidentCapabilityTool } from '../lib/resident/capability-tool.js'

const REPO = path.resolve('/repo')
const OTHER = path.resolve('/other')

/**
 * A plan with every field the tool renders.
 * @returns {Record<string, any>} plan.
 */
function samplePlan() {
  return {
    mode: 'capabilities',
    active: true,
    project: '/repo',
    core: 'core',
    groups: ['domain'],
    agents: {
      Athena: { name: 'Athena', group: 'core', model: 'strong', description: 'Default agent.\nSecond line.' },
      Metis: { name: 'Metis', group: 'core', description: 'Design advisor.' },
    },
    flows: [
      { id: 'core/flow-one', name: 'flow-one', group: 'core', description: 'Ship a thing.' },
      { id: 'core/交付流程', name: '交付', group: 'core' },
    ],
    model_layers: [
      { id: 'fast', label: 'Fast' },
      { id: 'standard', label: 'Standard' },
    ],
    model_default: 'standard',
    warnings: ['plan warning', 'dup warning'],
  }
}

test('resident_capability renders groups, agents, flows and layers', async () => {
  const calls = []
  const tool = createResidentCapabilityTool({
    capability: () => ({
      planFor: async (cwd) => {
        calls.push(cwd)
        return { plan: samplePlan(), warnings: ['outer warning', 'dup warning'] }
      },
    }),
    cwdOf: () => '/repo',
    hasStack: () => true,
  })
  const text = await tool.execute({ action: 'overview' }, { agent: { session: { id: 's' } } })
  assert.deepEqual(calls, [REPO])
  assert.ok(text.includes(`Capability plan for ${REPO}`))
  assert.match(text, /groups: core, domain/u)
  assert.match(text, /Athena \(core, strong\) — Default agent\./u)
  assert.match(text, /Metis \(core\) — Design advisor\./u)
  assert.match(text, /core\/flow-one — Ship a thing\./u)
  assert.match(text, /core\/交付流程 \(交付\)/u)
  assert.match(text, /standard\* \(Standard\)/u)
  assert.match(text, /plan warning/u)
  assert.match(text, /outer warning/u)
  assert.equal(text.match(/dup warning/gu)?.length, 1)
})

test('resident_capability accepts an explicit project and reports missing services', async () => {
  const calls = []
  const tool = createResidentCapabilityTool({
    capability: () => ({
      planFor: async (cwd) => {
        calls.push(cwd)
        return { plan: { flow: [] }, warnings: [] }
      },
    }),
    cwdOf: () => '/repo',
    hasStack: () => true,
  })
  const text = await tool.execute({ action: 'overview', project: OTHER }, {})
  assert.deepEqual(calls, [OTHER])
  assert.ok(text.includes(`Capability plan for ${OTHER}`))
  assert.match(text, /groups: \(none\)/u)
  assert.match(text, /agents:\n- \(none\)/u)

  const missing = createResidentCapabilityTool({ capability: () => undefined, cwdOf: () => '/repo', hasStack: () => true })
  assert.match(await missing.execute({ action: 'overview' }, {}), /error capability-unavailable/u)

  const relative = createResidentCapabilityTool({
    capability: () => ({ planFor: async () => ({ plan: {} }) }),
    cwdOf: () => '/repo',
    hasStack: () => true,
  })
  assert.match(await relative.execute({ action: 'overview', project: 'repo' }, {}), /error project-invalid/u)
})

test('resident_capability turns a resolver failure into plan-unavailable', async () => {
  const tool = createResidentCapabilityTool({
    capability: () => ({
      planFor: async () => {
        throw new Error('resolve failed')
      },
    }),
    cwdOf: () => '/repo',
    hasStack: () => true,
  })
  assert.match(await tool.execute({ action: 'overview' }, {}), /error plan-unavailable: cannot resolve capability groups: resolve failed/u)
})

test('resident_capability uses the real stack file guard', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'resident-capability-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  let calls = 0
  const tool = createResidentCapabilityTool({
    capability: () => ({
      planFor: async () => {
        calls += 1
        return { plan: samplePlan(), warnings: [] }
      },
    }),
    cwdOf: () => dir,
  })
  assert.match(await tool.execute({ action: 'overview' }, {}), /error project-not-initialized/u)
  assert.equal(calls, 0)

  await mkdir(path.join(dir, '.hnflow'), { recursive: true })
  await writeFile(path.join(dir, '.hnflow', 'stack.json'), '{}\n')
  assert.match(await tool.execute({ action: 'overview' }, {}), /Capability plan for/u)
  assert.equal(calls, 1)
})

test('resident_capability refuses an uninitialised project without resolving', async () => {
  let calls = 0
  const tool = createResidentCapabilityTool({
    capability: () => ({
      planFor: async () => {
        calls += 1
        return { plan: samplePlan(), warnings: [] }
      },
    }),
    cwdOf: () => '/repo',
    hasStack: () => false,
  })
  const text = await tool.execute({ action: 'overview' }, {})
  assert.match(text, /error project-not-initialized: .*stack\.json/u)
  assert.equal(calls, 0)
})

test('resident_capability reports omitted rows', async () => {
  const plan = samplePlan()
  plan.agents = Object.fromEntries(Array.from({ length: 22 }, (_, index) => [`A${index}`, { name: `A${index}` }]))
  plan.flows = Array.from({ length: 22 }, (_, index) => ({ id: `core/f${index}`, group: 'core', name: `f${index}` }))
  const tool = createResidentCapabilityTool({
    capability: () => ({ planFor: async () => ({ plan, warnings: [] }) }),
    cwdOf: () => '/repo',
    hasStack: () => true,
  })
  const text = await tool.execute({ action: 'overview' }, {})
  assert.equal(text.match(/- \+2 more/gu)?.length, 2)
})

test('resident_capability reports a missing cwd and plan warnings', async () => {
  const noCwd = createResidentCapabilityTool({
    capability: () => ({ planFor: async () => ({ plan: samplePlan() }) }),
    cwdOf: () => null,
    hasStack: () => true,
  })
  assert.match(await noCwd.execute({ action: 'overview' }, {}), /error cwd-unavailable/u)

  const noPlan = createResidentCapabilityTool({
    capability: () => ({ planFor: async () => ({ plan: null, warnings: ['resolve failed: timeout'] }) }),
    cwdOf: () => '/repo',
    hasStack: () => true,
  })
  assert.ok((await noPlan.execute({ action: 'overview' }, {})).includes(`no usable capability plan for ${REPO}: resolve failed: timeout`))
})

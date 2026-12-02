/**
 * The plugin-owned `check` node: registry, runner and static validation.
 *
 * The runner is the one place a flow can cause a child process, so each guard
 * (no shell, cwd containment, timeout, env allowlist, id-only reference) gets a
 * positive and a negative case.
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { makeService, seedWorkspace } from './helpers.js'
import { CHECK_OUTPUT_SCHEMA, declaredOutput } from '../lib/flow/definition.js'
import { loadChecks, runCheck, validateRegistry } from '../lib/flow/checks.js'
import { validateFlow } from '../lib/flow/validate.js'

/**
 * A flow whose only node runs the named registered check.
 * @param {string} checkId - registry id.
 * @returns {Record<string, any>} definition.
 */
function checkFlow(checkId) {
  return {
    schemaVersion: 2,
    flow: { id: 'fl-check', name: '检查流程' },
    input: { type: 'object', properties: {}, additionalProperties: true },
    nodes: [{ id: 'lint', type: 'check', check: checkId }],
    edges: [],
  }
}

/**
 * A fresh temp project root.
 * @returns {Promise<string>} root.
 */
async function tempRoot() {
  return mkdtemp(path.join(os.tmpdir(), 'hnflow-check-'))
}

/**
 * Write `.hnflow/checks.json` under a root.
 * @param {string} root - project root.
 * @param {Record<string, any>} registry - registry object.
 * @returns {Promise<void>} writes the file.
 */
async function writeRegistry(root, registry) {
  await mkdir(path.join(root, '.hnflow'), { recursive: true })
  await writeFile(path.join(root, '.hnflow', 'checks.json'), `${JSON.stringify(registry, null, 2)}\n`, 'utf8')
}

/** A working registry entry: prints `ok`, exits 0. */
const passEntry = () => ({ argv: [process.execPath, '-e', 'process.stdout.write("ok")'] })

test('a valid registry normalises entries and applies defaults', async () => {
  const root = await tempRoot()
  try {
    await writeRegistry(root, { version: 1, checks: { lint: passEntry(), 'unit-test': { argv: [process.execPath, '-e', 'process.exit(0)'], timeoutMs: 5000 } } })
    const loaded = await loadChecks(root)
    assert.equal(loaded.ok, true)
    assert.deepEqual([...loaded.checks.keys()], ['lint', 'unit-test'])
    const lint = loaded.checks.get('lint')
    assert.equal(lint.timeoutMs, 120000)
    assert.equal(lint.cwd, await realpath(root))
    assert.deepEqual(lint.env, {})
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a missing registry is reported as check-registry-missing', async () => {
  const root = await tempRoot()
  try {
    const loaded = await loadChecks(root)
    assert.equal(loaded.ok, false)
    assert.equal(loaded.code, 'check-registry-missing')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('bad registries are rejected with stable codes', async () => {
  const root = await tempRoot()
  try {
    for (const [registry, code] of [
      [{ version: 1, checks: {} }, 'check-registry-empty'],
      [{ version: 2, checks: { lint: passEntry() } }, 'check-registry-invalid'],
      [{ version: 1, checks: { Lint: passEntry() } }, 'check-registry-invalid'],
      [{ version: 1, checks: { lint: { argv: [] } } }, 'check-registry-invalid'],
      [{ version: 1, checks: { lint: { argv: [process.execPath], env: { SECRET: '1' } } } }, 'check-registry-invalid'],
      [{ version: 1, checks: { lint: { argv: [process.execPath], timeoutMs: 0 } } }, 'check-registry-invalid'],
    ]) {
      const result = await validateRegistry(registry, root)
      assert.equal(result.ok, false, JSON.stringify(registry))
      assert.equal(result.code, code, JSON.stringify(registry))
    }
    await writeFile(path.join(root, 'broken.json'), '{', 'utf8')
    await mkdir(path.join(root, '.hnflow'), { recursive: true })
    await writeFile(path.join(root, '.hnflow', 'checks.json'), '{', 'utf8')
    const broken = await loadChecks(root)
    assert.equal(broken.code, 'check-registry-invalid')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a registry cwd must stay inside the project root', async () => {
  const root = await tempRoot()
  try {
    const inside = await validateRegistry({ version: 1, checks: { lint: { ...passEntry(), cwd: '.' } } }, root)
    assert.equal(inside.ok, true)
    const outside = await validateRegistry({ version: 1, checks: { lint: { ...passEntry(), cwd: '..' } } }, root)
    assert.equal(outside.ok, false)
    assert.match(outside.message, /escapes the project root/u)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a check runs without a shell and returns a receipt', async () => {
  const loaded = await validateRegistry({ version: 1, checks: { lint: passEntry() } }, process.cwd())
  assert.equal(loaded.ok, true)
  const entry = loaded.checks.get('lint')
  const outcome = await runCheck(entry)
  assert.equal(outcome.ok, true)
  assert.equal(outcome.receipt.check, 'lint')
  assert.equal(outcome.receipt.exitCode, 0)
  assert.match(outcome.receipt.stdoutHash, /^sha256:/u)
  assert.equal(outcome.receipt.stdoutBytes, 2)
  assert.equal(outcome.receipt.stdoutTruncated, false)
  assert.ok(outcome.receipt.durationMs >= 0)
})

test('a failing check returns check-failed with the exit code', async () => {
  const loaded = await validateRegistry({ version: 1, checks: { lint: { argv: [process.execPath, '-e', 'process.stderr.write("bad\\n"); process.exit(3)'] } } }, process.cwd())
  const outcome = await runCheck(loaded.checks.get('lint'))
  assert.equal(outcome.ok, false)
  assert.equal(outcome.code, 'check-failed')
  assert.equal(outcome.receipt.exitCode, 3)
  assert.match(outcome.message, /exited 3: bad/u)
})

test('a hanging check is killed and returns check-timeout', async () => {
  const loaded = await validateRegistry({ version: 1, checks: { lint: { argv: [process.execPath, '-e', 'setTimeout(() => {}, 5000)'], timeoutMs: 200 } } }, process.cwd())
  const outcome = await runCheck(loaded.checks.get('lint'))
  assert.equal(outcome.ok, false)
  assert.equal(outcome.code, 'check-timeout')
  assert.equal(outcome.receipt.signal !== null, true)
})

test('a check node may only name a registered id', async () => {
  const flow = checkFlow('lint')
  const known = await validateFlow(flow, { extraNodeKinds: new Set(['check']), checks: { status: 'ok', ids: new Set(['lint']) } })
  assert.equal(known.ok, true, JSON.stringify(known.errors))
  const unknown = await validateFlow(checkFlow('nope'), { extraNodeKinds: new Set(['check']), checks: { status: 'ok', ids: new Set(['lint']) } })
  assert.equal(unknown.ok, false)
  assert.equal(unknown.errors[0].code, 'check-unknown')
  const missing = await validateFlow(flow, { extraNodeKinds: new Set(['check']), checks: { status: 'missing', ids: new Set() } })
  assert.equal(missing.errors[0].code, 'check-registry-missing')
  const empty = await validateFlow(flow, { extraNodeKinds: new Set(['check']), checks: { status: 'empty', ids: new Set() } })
  assert.equal(empty.errors[0].code, 'check-registry-invalid')
})

test('inline command fields are rejected and the output shape is fixed', async () => {
  const inline = checkFlow('lint')
  inline.nodes[0].argv = [process.execPath, '-e', 'process.exit(0)']
  inline.nodes[0].cwd = '.'
  inline.nodes[0].timeoutMs = 10
  const rejected = await validateFlow(inline, { extraNodeKinds: new Set(['check']), checks: { status: 'ok', ids: new Set(['lint']) } })
  assert.equal(rejected.ok, false)
  assert.deepEqual(rejected.errors.map((error) => error.code).sort(), ['check-command-inline', 'check-command-inline', 'check-command-inline'])
  const nameless = checkFlow('lint')
  delete nameless.nodes[0].check
  const missing = await validateFlow(nameless, { extraNodeKinds: new Set(['check']), checks: { status: 'ok', ids: new Set(['lint']) } })
  assert.equal(missing.errors[0].code, 'check-id-missing')
  assert.equal(declaredOutput({ type: 'check' }), CHECK_OUTPUT_SCHEMA)
})

test('the check kind runs end to end and records an artifact', async () => {
  const definition = checkFlow('lint')
  const seeded = await seedWorkspace(definition)
  await writeRegistry(seeded.workspace, { version: 1, checks: { lint: passEntry() } })
  const service = await makeService()
  try {
    const run = await (await service.run({ cwd: seeded.workspace, key: 'demo', input: {} })).settled
    assert.equal(run.status, 'succeeded', JSON.stringify(run.nodes.lint))
    assert.deepEqual(run.nodes.lint.output.results, [{ check: 'lint', accepted: true, exitCode: 0 }])
    assert.equal(run.nodes.lint.output.accepted, true)
    const artifact = await service.getArtifact(run.nodes.lint.artifactId)
    assert.equal(artifact.kind, 'check')
    assert.equal(artifact.value.receipt.check, 'lint')
  } finally {
    await service.close()
    await rm(seeded.root, { recursive: true, force: true })
  }
})

test('a failing check blocks the run with check-failed', async () => {
  const definition = checkFlow('lint')
  const seeded = await seedWorkspace(definition)
  await writeRegistry(seeded.workspace, { version: 1, checks: { lint: { argv: [process.execPath, '-e', 'process.exit(4)'] } } })
  const service = await makeService()
  try {
    const run = await (await service.run({ cwd: seeded.workspace, key: 'demo', input: {} })).settled
    assert.equal(run.status, 'failed')
    assert.equal(run.nodes.lint.diagnostic.code, 'check-failed')
  } finally {
    await service.close()
    await rm(seeded.root, { recursive: true, force: true })
  }
})

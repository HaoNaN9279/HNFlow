/**
 * The plugin-owned `check` node: registry, runner and static validation.
 *
 * The runner is the one place a flow can cause a child process, so each guard
 * (no shell, cwd containment, timeout, env allowlist, id-only reference) gets a
 * positive and a negative case.
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { makeService, seedWorkspace } from './helpers.js'
import { CHECK_OUTPUT_SCHEMA, declaredOutput } from '../lib/flow/definition.js'
import { loadChecks, runCheck, runCheckBatch, validateRegistry } from '../lib/flow/checks.js'
import { validateFlow } from '../lib/flow/validate.js'

/**
 * A flow whose only node runs the named registered checks.
 * @param {string|string[]} checkIds - registry id or ids.
 * @returns {Record<string, any>} definition.
 */
function checkFlow(checkIds) {
  return {
    schemaVersion: 2,
    flow: { id: 'fl-check', name: '检查流程' },
    input: { type: 'object', properties: {}, additionalProperties: true },
    nodes: [{ id: 'lint', type: 'check', checks: Array.isArray(checkIds) ? [...checkIds] : [checkIds] }],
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
    assert.equal(lint.group, 'default')
    assert.deepEqual(lint.env, {})
    assert.deepEqual(loaded.config, {
      concurrency: 1,
      failFast: false,
      cache: { enabled: false, dir: '.hnflow/cache/checks', maxEntries: 500, maxBytes: 209715200, toolchainDigest: '' },
    })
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
      [{ version: 1, concurrency: 0, checks: { lint: passEntry() } }, 'check-registry-invalid'],
      [{ version: 1, concurrency: 9, checks: { lint: passEntry() } }, 'check-registry-invalid'],
      [{ version: 1, failFast: 'yes', checks: { lint: passEntry() } }, 'check-registry-invalid'],
      [{ version: 1, checks: { lint: { ...passEntry(), group: 'Bad Group' } } }, 'check-registry-invalid'],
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
  assert.equal(outcome.receipt.exitCode !== 0 || outcome.receipt.signal !== null, true)
})

test('a check node may only name registered ids', async () => {
  const flow = checkFlow(['lint', 'typecheck'])
  const known = await validateFlow(flow, { extraNodeKinds: new Set(['check']), checks: { status: 'ok', ids: new Set(['lint', 'typecheck']) } })
  assert.equal(known.ok, true, JSON.stringify(known.errors))
  const unknown = await validateFlow(checkFlow(['lint', 'nope']), { extraNodeKinds: new Set(['check']), checks: { status: 'ok', ids: new Set(['lint']) } })
  assert.equal(unknown.ok, false)
  assert.equal(unknown.errors[0].code, 'check-unknown')
  const missing = await validateFlow(flow, { extraNodeKinds: new Set(['check']), checks: { status: 'missing', ids: new Set() } })
  assert.equal(missing.errors[0].code, 'check-registry-missing')
  const empty = await validateFlow(flow, { extraNodeKinds: new Set(['check']), checks: { status: 'empty', ids: new Set() } })
  assert.equal(empty.errors[0].code, 'check-registry-invalid')
  const blank = checkFlow('lint')
  blank.nodes[0].checks = []
  const emptyNode = await validateFlow(blank, { extraNodeKinds: new Set(['check']), checks: { status: 'ok', ids: new Set(['lint']) } })
  assert.equal(emptyNode.errors[0].code, 'check-id-invalid')
  const both = checkFlow('lint')
  both.nodes[0].check = 'lint'
  const mixed = await validateFlow(both, { extraNodeKinds: new Set(['check']), checks: { status: 'ok', ids: new Set(['lint']) } })
  assert.equal(mixed.errors[0].code, 'check-id-invalid')
  const legacy = { schemaVersion: 2, flow: { id: 'fl-check', name: '检查流程' }, input: { type: 'object', additionalProperties: true }, nodes: [{ id: 'lint', type: 'check', check: 'lint' }], edges: [] }
  const readable = await validateFlow(legacy, { extraNodeKinds: new Set(['check']), checks: { status: 'ok', ids: new Set(['lint']) } })
  assert.equal(readable.ok, true, JSON.stringify(readable.errors))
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
  delete nameless.nodes[0].checks
  const missing = await validateFlow(nameless, { extraNodeKinds: new Set(['check']), checks: { status: 'ok', ids: new Set(['lint']) } })
  assert.equal(missing.errors[0].code, 'check-id-missing')
  assert.equal(declaredOutput({ type: 'check' }), CHECK_OUTPUT_SCHEMA)
})

/** A check that only occupies its slot for `ms`. */
const slowEntry = (ms, group = 'default') => ({ argv: [process.execPath, '-e', `setTimeout(() => {}, ${ms})`], group })

test('checks of different groups run in parallel and keep the declared order', async () => {
  const root = await tempRoot()
  try {
    const loaded = await validateRegistry({ version: 1, concurrency: 2, checks: { a: slowEntry(250, 'one'), b: slowEntry(250, 'two'), c: slowEntry(250, 'three') } }, root)
    const started = Date.now()
    const batch = await runCheckBatch([loaded.checks.get('a'), loaded.checks.get('b'), loaded.checks.get('c')], { root, concurrency: 2 })
    const elapsed = Date.now() - started
    assert.deepEqual(batch.results.map((result) => result.check), ['a', 'b', 'c'])
    assert.equal(batch.firstFailure, null)
    assert.equal(batch.results.every((result) => result.accepted), true)
    assert.ok(elapsed < 700, `elapsed ${elapsed}ms`)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('checks of the same group stay serial even with free slots', async () => {
  const root = await tempRoot()
  try {
    const loaded = await validateRegistry({ version: 1, concurrency: 2, checks: { a: slowEntry(200, 'same'), b: slowEntry(200, 'same') } }, root)
    const started = Date.now()
    const batch = await runCheckBatch([loaded.checks.get('a'), loaded.checks.get('b')], { root, concurrency: 2 })
    const elapsed = Date.now() - started
    assert.equal(batch.results.every((result) => result.accepted), true)
    assert.ok(elapsed >= 380, `elapsed ${elapsed}ms`)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('the concurrency limit caps parallel checks', async () => {
  const root = await tempRoot()
  try {
    const entries = []
    for (const id of ['a', 'b', 'c', 'd']) {
      const loaded = await validateRegistry({ version: 1, checks: { [id]: slowEntry(200, id) } }, root)
      entries.push(loaded.checks.get(id))
    }
    const started = Date.now()
    const batch = await runCheckBatch(entries, { root, concurrency: 2 })
    const elapsed = Date.now() - started
    assert.equal(batch.results.every((result) => result.accepted), true)
    assert.ok(elapsed >= 380 && elapsed < 750, `elapsed ${elapsed}ms`)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('failFast stops the rest of the batch and marks it skipped', async () => {
  const root = await tempRoot()
  try {
    const loaded = await validateRegistry({
      version: 1,
      concurrency: 2,
      failFast: true,
      checks: {
        bad: { argv: [process.execPath, '-e', 'process.exit(2)'] },
        slow: slowEntry(3000, 'slow'),
        later: slowEntry(3000, 'later'),
      },
    }, root)
    const started = Date.now()
    const batch = await runCheckBatch([loaded.checks.get('bad'), loaded.checks.get('slow'), loaded.checks.get('later')], { root, concurrency: 2, failFast: true })
    const elapsed = Date.now() - started
    assert.equal(batch.firstFailure.code, 'check-failed')
    assert.equal(batch.results[0].accepted, false)
    assert.equal(batch.results[1].skipped, true)
    assert.equal(batch.results[2].skipped, true)
    assert.ok(elapsed < 2000, `elapsed ${elapsed}ms`)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a timeout kills the launcher, not just detaches it', async () => {
  const root = await tempRoot()
  try {
    const marker = path.join(root, 'launcher-marker.txt')
    const script = `setTimeout(() => { require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'late') }, 1500)`
    const loaded = await validateRegistry({ version: 1, checks: { slow: { argv: [process.execPath, '-e', script], timeoutMs: 300 } } }, root)
    const outcome = await runCheck(loaded.checks.get('slow'))
    assert.equal(outcome.code, 'check-timeout')
    await new Promise((resolve) => setTimeout(resolve, 1000))
    assert.equal(existsSync(marker), false)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('the check kind runs end to end and records an artifact', async () => {
  const definition = checkFlow('lint')
  const seeded = await seedWorkspace(definition)
  await writeRegistry(seeded.workspace, { version: 1, checks: { lint: passEntry() } })
  const service = await makeService()
  try {
    const run = await (await service.run({ cwd: seeded.workspace, key: 'demo', input: {} })).settled
    assert.equal(run.status, 'succeeded', JSON.stringify(run.nodes.lint))
    assert.equal(run.nodes.lint.output.results.length, 1)
    assert.equal(run.nodes.lint.output.results[0].check, 'lint')
    assert.equal(run.nodes.lint.output.results[0].accepted, true)
    assert.equal(run.nodes.lint.output.results[0].exitCode, 0)
    assert.match(run.nodes.lint.output.results[0].startedAt, /^\d{4}-/u)
    assert.equal(run.nodes.lint.output.receipts.length, 1)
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

/**
 * A temp project root initialised as a git repository with one commit.
 * @returns {Promise<string>} root.
 */
async function gitRoot() {
  const root = await tempRoot()
  const git = (...args) => {
    const result = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root, stdio: 'ignore' })
    assert.equal(result.status, 0, `git ${args.join(' ')} failed`)
  }
  git('init', '-q')
  await writeFile(path.join(root, 'README.md'), 'readme\n', 'utf8')
  git('add', '-A')
  git('commit', '-qm', 'init')
  return root
}

/**
 * A counter path outside the project root, so writes never move the fingerprint.
 * @returns {string} path.
 */
function counterFor() {
  return path.join(os.tmpdir(), `hnflow-check-counter-${process.pid}-${Math.random().toString(16).slice(2)}.txt`)
}

/**
 * Load the registry and run the named checks with its cache policy.
 * @param {string} root - project root.
 * @param {string[]} ids - check ids.
 * @returns {Promise<Record<string, any>>} batch outcome.
 */
async function runRegistered(root, ids) {
  const loaded = await loadChecks(root)
  assert.equal(loaded.ok, true, loaded.ok === false ? loaded.message : 'registry')
  return runCheckBatch(ids.map((id) => loaded.checks.get(id)), {
    root,
    concurrency: loaded.config.concurrency,
    failFast: loaded.config.failFast,
    cache: loaded.config.cache,
  })
}

test('a cacheable check hits its stored result', async () => {
  const root = await gitRoot()
  const counter = counterFor()
  try {
    await mkdir(path.join(root, 'src'))
    await writeFile(path.join(root, 'src', 'a.txt'), 'a', 'utf8')
    const script = `require('node:fs').appendFileSync(${JSON.stringify(counter)}, 'x')`
    await writeRegistry(root, { version: 1, cache: { enabled: true }, checks: { lint: { argv: [process.execPath, '-e', script], cacheable: true, inputs: ['src/**'] } } })
    const first = await runRegistered(root, ['lint'])
    assert.equal(first.results[0].cache.hit, false)
    assert.equal(readFileSync(counter, 'utf8').length, 1)
    const second = await runRegistered(root, ['lint'])
    assert.equal(second.results[0].cache.hit, true)
    assert.equal(second.receipts[0].cached, true)
    assert.equal(second.receipts[0].durationMs, 0)
    assert.match(second.receipts[0].sourceRunId, /^check-/u)
    assert.equal(readFileSync(counter, 'utf8').length, 1)
  } finally {
    await rm(root, { recursive: true, force: true })
    await rm(counter, { force: true })
  }
})

test('declared inputs and untracked files move the cache key', async () => {
  const root = await gitRoot()
  const counter = counterFor()
  try {
    await mkdir(path.join(root, 'src'))
    await writeFile(path.join(root, 'src', 'a.txt'), 'a', 'utf8')
    const script = `require('node:fs').appendFileSync(${JSON.stringify(counter)}, 'x')`
    await writeRegistry(root, { version: 1, cache: { enabled: true }, checks: { lint: { argv: [process.execPath, '-e', script], cacheable: true, inputs: ['src/**'] } } })
    await runRegistered(root, ['lint'])
    await writeFile(path.join(root, 'src', 'a.txt'), 'changed', 'utf8')
    const afterInputs = await runRegistered(root, ['lint'])
    assert.equal(afterInputs.results[0].cache.hit, false)
    await writeFile(path.join(root, 'extra.txt'), 'new', 'utf8')
    const afterUntracked = await runRegistered(root, ['lint'])
    assert.equal(afterUntracked.results[0].cache.hit, false)
    assert.equal(readFileSync(counter, 'utf8').length, 3)
  } finally {
    await rm(root, { recursive: true, force: true })
    await rm(counter, { force: true })
  }
})

test('a non-git project never caches', async () => {
  const root = await tempRoot()
  const counter = counterFor()
  try {
    await mkdir(path.join(root, 'src'))
    await writeFile(path.join(root, 'src', 'a.txt'), 'a', 'utf8')
    const script = `require('node:fs').appendFileSync(${JSON.stringify(counter)}, 'x')`
    await writeRegistry(root, { version: 1, cache: { enabled: true }, checks: { lint: { argv: [process.execPath, '-e', script], cacheable: true, inputs: ['src/**'] } } })
    await runRegistered(root, ['lint'])
    const second = await runRegistered(root, ['lint'])
    assert.equal(second.results[0].cache.hit, false)
    assert.equal(readFileSync(counter, 'utf8').length, 2)
    assert.equal(existsSync(path.join(root, '.hnflow', 'cache')), false)
  } finally {
    await rm(root, { recursive: true, force: true })
    await rm(counter, { force: true })
  }
})

test('a damaged cache entry is dropped and the check runs again', async () => {
  const root = await gitRoot()
  const counter = counterFor()
  try {
    await mkdir(path.join(root, 'src'))
    await writeFile(path.join(root, 'src', 'a.txt'), 'a', 'utf8')
    const script = `require('node:fs').appendFileSync(${JSON.stringify(counter)}, 'x')`
    await writeRegistry(root, { version: 1, cache: { enabled: true }, checks: { lint: { argv: [process.execPath, '-e', script], cacheable: true, inputs: ['src/**'] } } })
    await runRegistered(root, ['lint'])
    const dir = path.join(root, '.hnflow', 'cache', 'checks')
    const [file] = (await readdir(dir)).filter((name) => name.endsWith('.json'))
    await writeFile(path.join(dir, file), '{not json', 'utf8')
    const second = await runRegistered(root, ['lint'])
    assert.equal(second.results[0].cache.hit, false)
    assert.equal(readFileSync(counter, 'utf8').length, 2)
  } finally {
    await rm(root, { recursive: true, force: true })
    await rm(counter, { force: true })
  }
})

test('the cache prunes itself to maxEntries', async () => {
  const root = await gitRoot()
  try {
    await mkdir(path.join(root, 'src'))
    await writeFile(path.join(root, 'src', 'a.txt'), 'a', 'utf8')
    await writeRegistry(root, {
      version: 1,
      cache: { enabled: true, maxEntries: 1 },
      checks: {
        lint: { argv: [process.execPath, '-e', 'process.exit(0)'], cacheable: true, inputs: ['src/**'] },
        unit: { argv: [process.execPath, '-e', 'process.exit(0)'], cacheable: true, inputs: ['src/**'] },
      },
    })
    await runRegistered(root, ['lint'])
    await runRegistered(root, ['unit'])
    const files = (await readdir(path.join(root, '.hnflow', 'cache', 'checks'))).filter((name) => name.endsWith('.json'))
    assert.equal(files.length, 1)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('a check that moves the tree fails with check-inputs-changed', async () => {
  const root = await gitRoot()
  try {
    await mkdir(path.join(root, 'src'))
    await writeFile(path.join(root, 'src', 'a.txt'), 'a', 'utf8')
    const script = `require('node:fs').writeFileSync(${JSON.stringify(path.join(root, 'src', 'a.txt'))}, 'moved')`
    await writeRegistry(root, { version: 1, cache: { enabled: true }, checks: { lint: { argv: [process.execPath, '-e', script], cacheable: true, inputs: ['src/**'] } } })
    const outcome = await runRegistered(root, ['lint'])
    assert.equal(outcome.firstFailure.code, 'check-inputs-changed')
    assert.equal(existsSync(path.join(root, '.hnflow', 'cache', 'checks')), false)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

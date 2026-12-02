/**
 * Project check registry and runner.
 *
 * A flow never carries a command. It names a check id registered in the
 * project's `.hnflow/checks.json`, and this module turns that id into one
 * `spawn` that never passes through a shell. The trust model is the same as CI:
 * whoever can edit the registry can already edit the build scripts, so the
 * registry is the only place a command may live.
 */

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { access, mkdtemp, open, readFile, realpath, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

/** Check ids use the same grammar as extra node kinds. */
export const CHECK_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+){0,4}$/u
/** Where the registry lives, relative to the project root. */
export const CHECK_FILE = '.hnflow/checks.json'
/** A check that hangs must not hold a run forever. */
export const DEFAULT_TIMEOUT_MS = 120_000
/** Upper bound a running node cannot raise. */
export const MAX_TIMEOUT_MS = 600_000
/** How many checks one project may run at once; the registry cannot raise this. */
export const MAX_CONCURRENCY = 8
/** Environment keys a check may read; everything else stays in the plugin. */
export const ENV_ALLOWLIST = Object.freeze([
  'PATH',
  'PATHEXT',
  'SystemRoot',
  'SYSTEMROOT',
  'COMSPEC',
  'TEMP',
  'TMP',
  'HOME',
  'USERPROFILE',
  'LANG',
  'LC_ALL',
])
/** Fields a node must never carry: the command belongs to the registry. */
export const INLINE_FIELDS = Object.freeze(['argv', 'command', 'cmd', 'shell', 'cwd', 'timeout', 'timeoutMs', 'env', 'workingDir', 'output'])
/** Captured bytes per stream; larger output is truncated, never buffered whole. */
const MAX_STREAM_BYTES = 1_000_000

/**
 * Read and validate the registry of one project.
 * @param {string} root - project root.
 * @returns {Promise<{ok: true, checks: Map<string, Record<string, any>>} | {ok: false, code: string, message: string}>} registry.
 */
export async function loadChecks(root) {
  const base = String(root ?? '')
  if (base.length === 0) return { ok: false, code: 'check-registry-missing', message: 'the run has no project root to read .hnflow/checks.json from' }
  const file = path.join(base, ...CHECK_FILE.split('/'))
  let text
  try {
    text = await readFile(file, 'utf8')
  } catch {
    return { ok: false, code: 'check-registry-missing', message: `no check registry at ${CHECK_FILE}` }
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    return { ok: false, code: 'check-registry-invalid', message: `${CHECK_FILE} is not valid JSON: ${String(error?.message ?? error)}` }
  }
  return validateRegistry(parsed, base)
}

/**
 * Validate one parsed registry object.
 * @param {unknown} registry - parsed JSON.
 * @param {string} root - project root.
 * @returns {Promise<{ok: true, checks: Map<string, Record<string, any>>, config: {concurrency: number, failFast: boolean}} | {ok: false, code: string, message: string}>} registry.
 */
export async function validateRegistry(registry, root) {
  if (registry === null || typeof registry !== 'object' || Array.isArray(registry)) {
    return { ok: false, code: 'check-registry-invalid', message: `${CHECK_FILE} must be a JSON object` }
  }
  const record = /** @type {Record<string, any>} */ (registry)
  if (record.version !== undefined && record.version !== 1) {
    return { ok: false, code: 'check-registry-invalid', message: `${CHECK_FILE}.version must be 1` }
  }
  if (record.checks === null || typeof record.checks !== 'object' || Array.isArray(record.checks)) {
    return { ok: false, code: 'check-registry-invalid', message: `${CHECK_FILE}.checks must be an object` }
  }
  const entries = Object.entries(record.checks)
  if (entries.length === 0) return { ok: false, code: 'check-registry-empty', message: `${CHECK_FILE}.checks is empty` }
  let concurrency = 1
  if (record.concurrency !== undefined) {
    if (!Number.isInteger(record.concurrency) || record.concurrency < 1 || record.concurrency > MAX_CONCURRENCY) {
      return { ok: false, code: 'check-registry-invalid', message: `${CHECK_FILE}.concurrency must be an integer between 1 and ${MAX_CONCURRENCY}` }
    }
    concurrency = record.concurrency
  }
  if (record.failFast !== undefined && typeof record.failFast !== 'boolean') {
    return { ok: false, code: 'check-registry-invalid', message: `${CHECK_FILE}.failFast must be a boolean` }
  }
  const failFast = record.failFast === true
  const rootReal = await realpathOrSelf(root)
  /** @type {Map<string, Record<string, any>>} */
  const checks = new Map()
  for (const [id, raw] of entries) {
    if (!CHECK_ID.test(id)) return { ok: false, code: 'check-registry-invalid', message: `check id ${JSON.stringify(id)} must match ${CHECK_ID.source}` }
    const entry = await normalizeEntry(id, raw, rootReal)
    if (entry.ok === false) return { ok: false, code: 'check-registry-invalid', message: entry.message }
    checks.set(id, entry.value)
  }
  return { ok: true, checks, config: { concurrency, failFast } }
}

/**
 * Normalise one registry entry.
 * @param {string} id - check id.
 * @param {unknown} raw - entry.
 * @param {string} rootReal - real project root.
 * @returns {Promise<{ok: true, value: Record<string, any>} | {ok: false, message: string}>} entry.
 */
async function normalizeEntry(id, raw, rootReal) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, message: `check ${id} must be an object` }
  const entry = /** @type {Record<string, any>} */ (raw)
  const known = new Set(['argv', 'cwd', 'timeoutMs', 'env', 'group'])
  for (const key of Object.keys(entry)) {
    if (!known.has(key)) return { ok: false, message: `check ${id} has unknown field ${key}` }
  }
  if (!Array.isArray(entry.argv) || entry.argv.length === 0) return { ok: false, message: `check ${id}.argv must be a non-empty array` }
  for (const part of entry.argv) {
    if (typeof part !== 'string' || part.length === 0) return { ok: false, message: `check ${id}.argv must contain non-empty strings` }
    if (part.includes('\0')) return { ok: false, message: `check ${id}.argv must not contain NUL` }
  }
  let cwd = rootReal
  if (entry.cwd !== undefined) {
    if (typeof entry.cwd !== 'string' || entry.cwd.length === 0) return { ok: false, message: `check ${id}.cwd must be a non-empty string` }
    const candidate = path.resolve(rootReal, entry.cwd)
    const real = await realpathOrSelf(candidate)
    if (!inside(real, rootReal)) return { ok: false, message: `check ${id}.cwd escapes the project root` }
    try {
      await access(real, constants.R_OK | constants.X_OK)
    } catch {
      return { ok: false, message: `check ${id}.cwd is not a readable directory` }
    }
    cwd = real
  }
  let timeoutMs = DEFAULT_TIMEOUT_MS
  if (entry.timeoutMs !== undefined) {
    if (!Number.isInteger(entry.timeoutMs) || entry.timeoutMs < 1 || entry.timeoutMs > MAX_TIMEOUT_MS) {
      return { ok: false, message: `check ${id}.timeoutMs must be an integer between 1 and ${MAX_TIMEOUT_MS}` }
    }
    timeoutMs = entry.timeoutMs
  }
  /** @type {Record<string, string>} */
  const env = {}
  if (entry.env !== undefined) {
    if (entry.env === null || typeof entry.env !== 'object' || Array.isArray(entry.env)) return { ok: false, message: `check ${id}.env must be an object` }
    for (const [key, value] of Object.entries(entry.env)) {
      if (!ENV_ALLOWLIST.includes(key)) return { ok: false, message: `check ${id}.env may only set ${ENV_ALLOWLIST.join(', ')}` }
      if (typeof value !== 'string') return { ok: false, message: `check ${id}.env.${key} must be a string` }
      env[key] = value
    }
  }
  let group = 'default'
  if (entry.group !== undefined) {
    if (typeof entry.group !== 'string' || !CHECK_ID.test(entry.group)) {
      return { ok: false, message: `check ${id}.group must match ${CHECK_ID.source}` }
    }
    group = entry.group
  }
  return { ok: true, value: Object.freeze({ id, group, argv: Object.freeze([...entry.argv]), cwd, timeoutMs, env: Object.freeze(env) }) }
}

/**
 * Execute one check entry without a shell.
 *
 * The child writes to files rather than pipes: the DSH Windows sandbox denies
 * piped stdio, and file capture keeps the executor usable inside that sandbox
 * while still hashing exactly what the command wrote.
 * @param {Record<string, any>} entry - normalised entry.
 * @param {{timeoutMs?: number, controller?: {aborted: boolean, track: (kill: () => void) => () => void}}} [options] - the node cannot extend the bound; the controller may abort the process group.
 * @returns {Promise<{ok: true, receipt: Record<string, any>} | {ok: false, code: 'check-failed'|'check-timeout'|'check-aborted', message: string, receipt: Record<string, any>}}>} outcome.
 */
export async function runCheck(entry, options = {}) {
  const timeoutMs = Math.max(1, Math.min(Number.isInteger(options.timeoutMs) ? options.timeoutMs : entry.timeoutMs, MAX_TIMEOUT_MS))
  const startedAt = new Date().toISOString()
  const started = Date.now()
  const environment = buildEnv(entry.env ?? {})
  const scratch = await mkdtemp(path.join(tmpdir(), 'hnflow-check-'))
  const stdoutPath = path.join(scratch, 'stdout')
  const stderrPath = path.join(scratch, 'stderr')
  let stdoutHandle = null
  let stderrHandle = null
  let timedOut = false
  /** @type {{code: number|null, signal: string|null} | null} */
  let closed = null
  /** @type {Error | null} */
  let spawnError = null
  try {
    stdoutHandle = await open(stdoutPath, 'w')
    stderrHandle = await open(stderrPath, 'w')
    const child = spawn(entry.argv[0], entry.argv.slice(1), {
      cwd: entry.cwd,
      env: environment,
      shell: false,
      // A POSIX child gets its own process group so a timeout kills the tree,
      // not just the launcher that a script usually spawns.
      detached: process.platform !== 'win32',
      stdio: ['ignore', stdoutHandle.fd, stderrHandle.fd],
      windowsHide: true,
    })
    const untrack = options.controller?.track === undefined ? () => undefined : options.controller.track(() => killTree(child))
    const timer = setTimeout(() => {
      timedOut = true
      killTree(child)
    }, timeoutMs)
    await new Promise((resolve) => {
      child.once('error', (error) => {
        spawnError = error
        resolve(undefined)
      })
      child.once('close', (code, signal) => {
        closed = { code, signal }
        resolve(undefined)
      })
    })
    clearTimeout(timer)
    untrack()
    await stdoutHandle.close()
    stdoutHandle = null
    await stderrHandle.close()
    stderrHandle = null
    const stdout = await readCapture(stdoutPath)
    const stderr = await readCapture(stderrPath)
    const durationMs = Date.now() - started
    const finishedAt = new Date().toISOString()
    const receipt = Object.freeze({
      check: entry.id,
      argv: [...entry.argv],
      cwd: entry.cwd,
      exitCode: closed?.code ?? null,
      signal: closed?.signal ?? null,
      startedAt,
      finishedAt,
      durationMs,
      stdoutHash: hash(stdout.text, stdout.bytes),
      stderrHash: hash(stderr.text, stderr.bytes),
      stdoutBytes: stdout.bytes,
      stderrBytes: stderr.bytes,
      stdoutTruncated: stdout.truncated,
      stderrTruncated: stderr.truncated,
    })
    if (options.controller?.aborted === true) {
      return { ok: false, code: 'check-aborted', message: `check ${entry.id} was aborted after an earlier failure`, receipt }
    }
    if (timedOut) {
      return { ok: false, code: 'check-timeout', message: `check ${entry.id} exceeded ${timeoutMs}ms`, receipt }
    }
    if (spawnError !== null) {
      return { ok: false, code: 'check-failed', message: `check ${entry.id} could not start: ${String(spawnError.message)}`, receipt }
    }
    if ((closed?.code ?? 1) !== 0) {
      const detail = stderr.text.trim().split(/\r?\n/u)[0] ?? ''
      return { ok: false, code: 'check-failed', message: `check ${entry.id} exited ${closed?.code ?? 'without a code'}${detail.length > 0 ? `: ${detail}` : ''}`, receipt }
    }
    return { ok: true, receipt }
  } finally {
    if (stdoutHandle !== null) await stdoutHandle.close().catch(() => undefined)
    if (stderrHandle !== null) await stderrHandle.close().catch(() => undefined)
    await rm(scratch, { recursive: true, force: true }).catch(() => undefined)
  }
}

/** Executors keyed by real project root: one semaphore and one group queue per project. */
const EXECUTORS = new Map()

/**
 * Run the checks of one node in the node's declared order.
 *
 * Checks in different groups run in parallel up to the project concurrency;
 * checks in one group stay serial. With `failFast` the first failure aborts the
 * rest of this batch: running process groups are killed and queued entries are
 * reported as skipped.
 * @param {Record<string, any>[]} entries - normalised entries in node order.
 * @param {{root?: string, concurrency?: number, failFast?: boolean}} [options] - registry policy.
 * @returns {Promise<{results: object[], receipts: (object|null)[], aborted: boolean, firstFailure: {code: string, message: string}|null}>} batch outcome.
 */
export async function runCheckBatch(entries, options = {}) {
  const list = Array.isArray(entries) ? entries.filter((entry) => entry !== null && typeof entry === 'object') : []
  const concurrency = Math.max(1, Math.min(Number.isInteger(options.concurrency) ? options.concurrency : 1, MAX_CONCURRENCY))
  const failFast = options.failFast === true
  const rootReal = await realpathOrSelf(String(options.root ?? list[0]?.cwd ?? process.cwd()))
  const executor = executorFor(rootReal, concurrency)
  const controller = createBatchController()
  const results = new Array(list.length).fill(null)
  const receipts = new Array(list.length).fill(null)
  let firstFailure = null
  await Promise.all(list.map((entry, index) => withGroup(executor, String(entry.group ?? 'default'), () => withSlot(executor, async () => {
    if (controller.aborted) {
      results[index] = skippedResult(entry)
      return
    }
    const outcome = await runCheck(entry, { controller })
    receipts[index] = outcome.receipt
    if (outcome.ok === true) {
      results[index] = resultOf(entry, outcome.receipt, true)
      return
    }
    if (outcome.code === 'check-aborted') {
      results[index] = skippedResult(entry)
      return
    }
    results[index] = resultOf(entry, outcome.receipt, false)
    if (firstFailure === null) firstFailure = { code: outcome.code, message: outcome.message }
    if (failFast) controller.abort()
  }))))
  return { results, receipts, aborted: firstFailure !== null, firstFailure }
}

/**
 * The per-project executor: a semaphore shared by every check node of the
 * project in this process, and one serial queue per group.
 * @param {string} root - real project root.
 * @param {number} concurrency - registry concurrency.
 * @returns {{concurrency: number, active: number, waiters: Function[], groups: Map<string, Promise<unknown>>}} executor.
 */
function executorFor(root, concurrency) {
  let executor = EXECUTORS.get(root)
  if (executor === undefined) {
    executor = { concurrency, active: 0, waiters: [], groups: new Map() }
    EXECUTORS.set(root, executor)
  }
  executor.concurrency = concurrency
  return executor
}

/**
 * Take one of the executor's slots, waiting when the budget is spent.
 * @param {{concurrency: number, active: number, waiters: Function[]}} executor - executor.
 * @param {() => Promise<any>} fn - work.
 * @returns {Promise<any>} work result.
 */
async function withSlot(executor, fn) {
  while (executor.active >= executor.concurrency) await new Promise((resolve) => executor.waiters.push(resolve))
  executor.active += 1
  try {
    return await fn()
  } finally {
    executor.active -= 1
    const next = executor.waiters.shift()
    if (next !== undefined) next()
  }
}

/**
 * Serialise checks that share a group, leaving other groups free to run.
 * @param {{groups: Map<string, Promise<unknown>>}} executor - executor.
 * @param {string} group - group name.
 * @param {() => Promise<any>} fn - work.
 * @returns {Promise<any>} work result.
 */
async function withGroup(executor, group, fn) {
  const previous = executor.groups.get(group) ?? Promise.resolve()
  let release = () => undefined
  const gate = new Promise((resolve) => { release = resolve })
  const tail = previous.then(() => gate)
  executor.groups.set(group, tail)
  await previous
  try {
    return await fn()
  } finally {
    release()
    tail.then(() => { if (executor.groups.get(group) === tail) executor.groups.delete(group) })
  }
}

/**
 * A batch abort handle: tracks running kill functions so one failure can stop
 * every process group of the same batch.
 * @returns {{aborted: boolean, abort: () => void, track: (kill: () => void) => () => void}} controller.
 */
function createBatchController() {
  /** @type {Set<() => void>} */
  const kills = new Set()
  return {
    aborted: false,
    abort() {
      this.aborted = true
      for (const kill of kills) kill()
    },
    track(kill) {
      if (this.aborted) kill()
      kills.add(kill)
      return () => kills.delete(kill)
    },
  }
}

/**
 * Kill a check and everything it spawned.
 * @param {{pid?: number, kill: (signal: string) => boolean}} child - spawned process.
 * @returns {void}
 */
function killTree(child) {
  const pid = child?.pid
  if (!Number.isInteger(pid)) {
    try { child.kill('SIGKILL') } catch { /* already gone */ }
    return
  }
  if (process.platform === 'win32') {
    // taskkill /T is the only tree kill on Windows, but a restricted host may
    // deny it (access denied); then the direct child handle is the fallback.
    const killer = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    const fallback = setTimeout(() => {
      try { child.kill('SIGKILL') } catch { /* already gone */ }
    }, 2000)
    const direct = () => {
      clearTimeout(fallback)
      try { child.kill('SIGKILL') } catch { /* already gone */ }
    }
    killer.on('error', direct)
    killer.on('close', (code) => { if (code !== 0) direct() })
  } else {
    try {
      process.kill(-pid, 'SIGKILL')
    } catch {
      try { child.kill('SIGKILL') } catch { /* already gone */ }
    }
  }
}

/**
 * The per-check result entry of the node output.
 * @param {Record<string, any>} entry - entry.
 * @param {Record<string, any>} receipt - execution receipt.
 * @param {boolean} accepted - whether the check passed.
 * @returns {object} result.
 */
function resultOf(entry, receipt, accepted) {
  /** @type {Record<string, any>} */
  const result = {
    check: entry.id,
    accepted,
    startedAt: receipt.startedAt,
    finishedAt: receipt.finishedAt,
    durationMs: receipt.durationMs,
  }
  if (Number.isInteger(receipt.exitCode)) result.exitCode = receipt.exitCode
  return result
}

/**
 * A check that never started because an earlier failure aborted the batch.
 * @param {Record<string, any>} entry - entry.
 * @returns {object} result.
 */
function skippedResult(entry) {
  const now = new Date().toISOString()
  return { check: entry.id, accepted: false, skipped: true, startedAt: now, finishedAt: now, durationMs: 0 }
}

/**
 * Read one captured stream, bounded.
 * @param {string} file - capture file.
 * @returns {Promise<{text: string, bytes: number, truncated: boolean}>} capture.
 */
async function readCapture(file) {
  let size = 0
  try {
    size = (await stat(file)).size
  } catch {
    return { text: '', bytes: 0, truncated: false }
  }
  if (size === 0) return { text: '', bytes: 0, truncated: false }
  const handle = await open(file, 'r')
  try {
    const buffer = Buffer.alloc(Math.min(size, MAX_STREAM_BYTES))
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
    return { text: buffer.subarray(0, bytesRead).toString('utf8'), bytes: size, truncated: size > MAX_STREAM_BYTES }
  } finally {
    await handle.close()
  }
}

/**
 * Build the child environment: the platform defaults a command needs, plus the
 * registry's allowlisted overrides. Nothing else leaks in.
 * @param {Record<string, string>} overrides - entry env.
 * @returns {Record<string, string>} environment.
 */
function buildEnv(overrides) {
  /** @type {Record<string, string>} */
  const environment = {}
  for (const key of ENV_ALLOWLIST) {
    const value = process.env[key]
    if (value !== undefined) environment[key] = value
  }
  Object.assign(environment, overrides)
  return environment
}

/**
 * Hash a captured stream; the byte count keeps truncation visible.
 * @param {string} text - captured text.
 * @param {number} bytes - full byte count.
 * @returns {string} `sha256:<hex>`.
 */
function hash(text, bytes) {
  return `sha256:${createHash('sha256').update(text, 'utf8').update(String(bytes)).digest('hex')}`
}

/**
 * realpath, or the resolved path when it does not exist yet.
 * @param {string} target - path.
 * @returns {Promise<string>} resolved path.
 */
async function realpathOrSelf(target) {
  try {
    return await realpath(target)
  } catch {
    return path.resolve(target)
  }
}

/**
 * Whether `child` is `parent` or lives under it (case-insensitive on win32).
 * @param {string} child - candidate path.
 * @param {string} parent - root path.
 * @returns {boolean} containment.
 */
function inside(child, parent) {
  const [a, b] = process.platform === 'win32' ? [child.toLowerCase(), parent.toLowerCase()] : [child, parent]
  return a === b || a.startsWith(b.endsWith(path.sep) ? b : `${b}${path.sep}`)
}

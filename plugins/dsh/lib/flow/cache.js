/**
 * Local result cache for cacheable checks.
 *
 * A cache hit must never stand in for work the tree no longer matches, so the
 * key binds the registry entry, the declared inputs and a fingerprint of the
 * whole working tree. Everything here is best effort: a broken or unwritable
 * cache degrades to "run the check", never to a failed run.
 */

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstat, mkdir, mkdtemp, open, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

/** Prefix that versions the whole key formula. */
export const CACHE_KEY_PREFIX = 'check-cache-v1'
/** Version of one stored entry. */
export const CACHE_ENTRY_VERSION = 1
/** Where check entries live by default, relative to the project root. */
export const DEFAULT_CACHE_DIR = '.hnflow/cache/checks'
/** Default number of entries kept before the oldest are pruned. */
export const DEFAULT_MAX_ENTRIES = 500
/** Default number of bytes kept before the oldest are pruned. */
export const DEFAULT_MAX_BYTES = 209_715_200

/**
 * sha256 of a string or buffer, hex encoded.
 * @param {string|Buffer} input - content.
 * @returns {string} hex digest.
 */
export function sha256Hex(input) {
  return createHash('sha256').update(input).digest('hex')
}

/**
 * Compile one input glob. `**` spans directories, `*` stays inside a segment.
 * Absolute patterns and `..` segments are rejected by the caller.
 * @param {string} pattern - glob, POSIX style.
 * @returns {RegExp} matcher.
 */
export function compileGlob(pattern) {
  const source = String(pattern).replaceAll('\\', '/')
  let out = ''
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (char === '*') {
      if (source[index + 1] === '*') {
        index += 1
        if (source[index + 1] === '/') {
          index += 1
          out += '(?:.*/)?'
        } else {
          out += '.*'
        }
      } else {
        out += '[^/]*'
      }
    } else if (char === '?') {
      out += '[^/]'
    } else {
      out += char.replace(/[.+^${}()|[\]\\]/gu, '\\$&')
    }
  }
  return new RegExp(`^${out}$`, 'u')
}

/**
 * Whether one declared input pattern is usable: relative, inside the root.
 * @param {string} pattern - glob.
 * @returns {boolean} usable.
 */
export function validInputPattern(pattern) {
  if (typeof pattern !== 'string' || pattern.length === 0) return false
  const normalised = pattern.replaceAll('\\', '/')
  if (normalised.startsWith('/') || /^[A-Za-z]:/u.test(normalised)) return false
  return !normalised.split('/').includes('..')
}

/**
 * Hash of the declared inputs: sorted relative paths plus their bytes.
 * @param {string} root - project root, real path.
 * @param {string[]} patterns - input globs.
 * @returns {Promise<{ok: true, digest: string} | {ok: false, message: string}>} digest.
 */
export async function computeInputsDigest(root, patterns) {
  if (!Array.isArray(patterns) || patterns.length === 0) return { ok: false, message: 'a cacheable check needs at least one input pattern' }
  for (const pattern of patterns) {
    if (!validInputPattern(pattern)) return { ok: false, message: `input pattern ${JSON.stringify(pattern)} must be relative and stay inside the project root` }
  }
  let matchers
  try {
    matchers = patterns.map((pattern) => compileGlob(pattern))
  } catch {
    return { ok: false, message: 'an input pattern is not a valid glob' }
  }
  const files = (await walkFiles(root)).sort()
  const matched = files.filter((file) => matchers.some((matcher) => matcher.test(file)))
  const hash = createHash('sha256').update('check-inputs-v1\0')
  for (const file of matched) {
    const absolute = path.join(root, ...file.split('/'))
    let content
    try {
      const info = await lstat(absolute)
      if (info.isSymbolicLink()) {
        content = Buffer.from(`symlink:${await readFile(absolute, 'utf8')}`)
      } else if (info.isFile()) {
        content = await readFile(absolute)
      } else {
        continue
      }
    } catch {
      continue
    }
    hash.update(file).update('\0').update(content).update('\0')
  }
  return { ok: true, digest: hash.digest('hex') }
}

/**
 * Fingerprint of the working tree: HEAD, `git diff HEAD`, untracked files and
 * the registry itself. Returns null when the root is not a git repository or
 * git cannot be read; callers then disable caching instead of weakening the key.
 * @param {string} root - project root, real path.
 * @returns {Promise<{ok: true, fingerprint: string} | {ok: false, message: string}>} fingerprint.
 */
export async function computeRepoFingerprint(root) {
  const head = await capture('git', ['rev-parse', 'HEAD'], root)
  if (head === null || head.code !== 0) return { ok: false, message: 'the project is not a git repository' }
  const diff = await capture('git', ['diff', '--binary', '--no-ext-diff', 'HEAD', '--'], root)
  if (diff === null || diff.code !== 0) return { ok: false, message: 'git diff HEAD failed' }
  const untracked = await capture('git', ['ls-files', '--others', '--exclude-standard', '-z'], root)
  if (untracked === null || untracked.code !== 0) return { ok: false, message: 'git ls-files failed' }
  const hash = createHash('sha256').update('check-repo-v1\0')
  hash.update(head.text.trim()).update('\0').update(diff.text)
  const files = untracked.text.split('\0').filter((file) => file.length > 0).sort()
  for (const file of files) {
    const relative = file.replaceAll('\\', '/')
    if (relative === '.hnflow/cache' || relative.startsWith('.hnflow/cache/')) continue
    const absolute = path.join(root, ...relative.split('/'))
    let content
    try {
      const info = await lstat(absolute)
      content = info.isSymbolicLink() ? Buffer.from(`symlink:${await readFile(absolute, 'utf8')}`) : info.isFile() ? await readFile(absolute) : null
    } catch {
      content = null
    }
    if (content === null) continue
    hash.update('untracked\0').update(relative).update('\0').update(content).update('\0')
  }
  let registry = ''
  try {
    registry = await readFile(path.join(root, '.hnflow', 'checks.json'), 'utf8')
  } catch {
    registry = ''
  }
  hash.update('registry\0').update(registry)
  return { ok: true, fingerprint: hash.digest('hex') }
}

/**
 * The cache key of one check invocation.
 * @param {{check: string, argv: string[], cwd: string, env: Record<string, string>, timeoutMs: number, cacheVersion: number, inputsDigest: string, repoFingerprint: string, toolchainDigest?: string}} parts - key parts.
 * @returns {string} key.
 */
export function computeCacheKey(parts) {
  const env = Object.keys(parts.env ?? {}).sort().map((key) => `${key}=${parts.env[key]}`)
  const payload = [
    CACHE_KEY_PREFIX,
    parts.check,
    JSON.stringify(parts.argv ?? []),
    parts.cwd,
    JSON.stringify(env),
    String(parts.timeoutMs),
    String(parts.cacheVersion),
    parts.inputsDigest,
    parts.repoFingerprint,
    parts.toolchainDigest ?? '',
  ]
  return sha256Hex(payload.join('\0'))
}

/**
 * Read one entry; null on miss or on any damage (a damaged entry is dropped).
 * @param {string} dir - cache directory.
 * @param {string} key - cache key.
 * @returns {Promise<Record<string, any> | null>} entry.
 */
export async function readCacheEntry(dir, key) {
  const file = path.join(dir, `${key}.json`)
  try {
    const entry = JSON.parse(await readFile(file, 'utf8'))
    if (entry === null || typeof entry !== 'object' || entry.version !== CACHE_ENTRY_VERSION || entry.key !== key) throw new Error('bad entry')
    if (entry.receipt === null || typeof entry.receipt !== 'object') throw new Error('bad receipt')
    return entry
  } catch (error) {
    await rm(file, { force: true }).catch(() => undefined)
    return null
  }
}

/**
 * Write one entry through a temp file plus rename; failures are swallowed.
 * @param {string} dir - cache directory.
 * @param {string} key - cache key.
 * @param {Record<string, any>} entry - stored entry.
 * @param {{maxEntries?: number, maxBytes?: number}} [limits] - pruning limits after the write.
 * @returns {Promise<boolean>} whether the entry landed.
 */
export async function writeCacheEntry(dir, key, entry, limits = {}) {
  try {
    await mkdir(dir, { recursive: true })
    const file = path.join(dir, `${key}.json`)
    const tmp = path.join(dir, `${key}.${process.pid}.${Date.now()}.tmp`)
    await writeFile(tmp, JSON.stringify(entry), 'utf8')
    await rename(tmp, file)
    await pruneCache(dir, limits).catch(() => undefined)
    return true
  } catch {
    return false
  }
}

/**
 * Drop entries until the directory fits the entry and byte budgets (oldest first).
 * @param {string} dir - cache directory.
 * @param {{maxEntries?: number, maxBytes?: number}} [limits] - budgets.
 * @returns {Promise<void>} resolution.
 */
export async function pruneCache(dir, limits = {}) {
  const maxEntries = Number.isInteger(limits.maxEntries) && limits.maxEntries >= 0 ? limits.maxEntries : DEFAULT_MAX_ENTRIES
  const maxBytes = Number.isInteger(limits.maxBytes) && limits.maxBytes >= 0 ? limits.maxBytes : DEFAULT_MAX_BYTES
  let names
  try {
    names = (await readdir(dir)).filter((name) => name.endsWith('.json'))
  } catch {
    return
  }
  const entries = []
  for (const name of names) {
    try {
      const info = await stat(path.join(dir, name))
      entries.push({ name, size: info.size, mtimeMs: info.mtimeMs })
    } catch {
      continue
    }
  }
  entries.sort((left, right) => left.mtimeMs - right.mtimeMs)
  let count = entries.length
  let bytes = entries.reduce((total, entry) => total + entry.size, 0)
  for (const entry of entries) {
    if (count <= maxEntries && bytes <= maxBytes) break
    await rm(path.join(dir, entry.name), { force: true }).catch(() => undefined)
    count -= 1
    bytes -= entry.size
  }
}

/**
 * Run a command and capture its output through files: the sandbox denies pipes
 * to children, and only git's text output is needed here.
 * @param {string} command - executable.
 * @param {string[]} args - arguments.
 * @param {string} cwd - working directory.
 * @returns {Promise<{code: number|null, text: string} | null>} result, or null when it could not start.
 */
async function capture(command, args, cwd) {
  const scratch = await mkdtemp(path.join(tmpdir(), 'hnflow-git-'))
  const stdoutPath = path.join(scratch, 'stdout')
  const stderrPath = path.join(scratch, 'stderr')
  let stdoutHandle = null
  let stderrHandle = null
  try {
    stdoutHandle = await open(stdoutPath, 'w')
    stderrHandle = await open(stderrPath, 'w')
    const child = spawn(command, args, {
      cwd,
      shell: false,
      stdio: ['ignore', stdoutHandle.fd, stderrHandle.fd],
      windowsHide: true,
    })
    const closed = await new Promise((resolve) => {
      child.once('error', () => resolve(null))
      child.once('close', (code) => resolve({ code }))
    })
    await stdoutHandle.close()
    stdoutHandle = null
    await stderrHandle.close()
    stderrHandle = null
    if (closed === null) return null
    return { code: closed.code, text: await readFile(stdoutPath, 'utf8') }
  } finally {
    if (stdoutHandle !== null) await stdoutHandle.close().catch(() => undefined)
    if (stderrHandle !== null) await stderrHandle.close().catch(() => undefined)
    await rm(scratch, { recursive: true, force: true }).catch(() => undefined)
  }
}

/**
 * Every regular file below the root, as POSIX relative paths. VCS metadata and
 * the cache itself never take part in a fingerprint.
 * @param {string} root - project root.
 * @returns {Promise<string[]>} files.
 */
async function walkFiles(root) {
  /** @type {string[]} */
  const files = []
  const stack = ['']
  while (stack.length > 0) {
    const relative = stack.pop() ?? ''
    const absolute = relative.length === 0 ? root : path.join(root, ...relative.split('/'))
    let entries
    try {
      entries = await readdir(absolute, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (relative === '' && (entry.name === '.git' || entry.name === 'node_modules')) continue
      if (relative === '.hnflow' && entry.name === 'cache') continue
      const next = relative.length === 0 ? entry.name : `${relative}/${entry.name}`
      if (entry.isDirectory()) {
        stack.push(next)
      } else if (entry.isFile() || entry.isSymbolicLink()) {
        files.push(next)
      }
    }
  }
  return files
}

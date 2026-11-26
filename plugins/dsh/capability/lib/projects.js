/**
 * Machine-local registry of projects that activated HNFlow.
 *
 * The registry lives at the HNFlow repository root and is git-ignored. It is a
 * reverse lookup for maintainers, not the source of truth for whether a project
 * is still active: entries are upserted on activation and never pruned.
 */

import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

export const REGISTRY_FILE = 'projects.local.json'
export const SCHEMA_VERSION = 1

const FIELDS = ['path', 'name', 'hnflow_repo', 'first_seen', 'last_seen']
const queues = new Map()

const toPosix = (value) => value.replace(/\\/g, '/')

/** Path comparison key, case-insensitive on Windows by path semantics. */
const keyOf = (value) => {
  const normalized = toPosix(value).replace(/\/+$/, '')
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized
}

const timestamp = (value) => {
  const date = value instanceof Date ? value : new Date(value)
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

/**
 * @param {string} repo - HNFlow repository root.
 * @returns {string} registry file path.
 */
export function registryPath(repo) {
  return path.join(repo, REGISTRY_FILE)
}

const isEntry = (value) =>
  value !== null &&
  typeof value === 'object' &&
  FIELDS.every((field) => typeof value[field] === 'string' && value[field].length > 0)

const pick = (value) => Object.fromEntries(FIELDS.map((field) => [field, value[field]]))

/**
 * Read and validate the registry.
 *
 * A missing file is an empty registry; an unreadable or malformed file is an
 * error so a later write can refuse to overwrite data it does not understand.
 * @param {string} repo - HNFlow repository root.
 * @returns {Promise<{schema_version: number, projects: object[]}>} registry document.
 */
export async function readRegistry(repo) {
  const file = registryPath(repo)
  let text
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') return { schema_version: SCHEMA_VERSION, projects: [] }
    throw error
  }
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    throw new Error(`${file}: invalid JSON: ${error.message}`)
  }
  if (parsed === null || typeof parsed !== 'object' || parsed.schema_version !== SCHEMA_VERSION) {
    throw new Error(`${file}: unsupported schema_version`)
  }
  if (!Array.isArray(parsed.projects)) throw new Error(`${file}: projects must be a list`)
  return {
    schema_version: SCHEMA_VERSION,
    projects: parsed.projects.filter(isEntry).map(pick),
  }
}

/**
 * Upsert one project into the registry.
 *
 * Writes are serialised per registry file inside this process. The final rename
 * is atomic, but two processes can still race; the last writer wins.
 * @param {{repo: string, projectDir: string, now?: Date|string}} options - registry target.
 * @returns {Promise<{ok: boolean, file: string, project: string, last_seen: string}>} result.
 */
export function recordProject({ repo, projectDir, now = new Date() }) {
  if (typeof repo !== 'string' || repo.length === 0) throw new Error('repo is required')
  if (typeof projectDir !== 'string' || projectDir.length === 0) {
    throw new Error('projectDir is required')
  }
  const file = registryPath(repo)
  const previous = queues.get(file) ?? Promise.resolve()
  const task = previous.catch(() => {}).then(() => writeOne({ repo, projectDir, now }))
  queues.set(file, task)
  task
    .finally(() => {
      if (queues.get(file) === task) queues.delete(file)
    })
    .catch(() => {})
  return task
}

/**
 * @param {{repo: string, projectDir: string, now: Date|string}} options - one write.
 * @returns {Promise<{ok: boolean, file: string, project: string, last_seen: string}>} result.
 */
async function writeOne({ repo, projectDir, now }) {
  const file = registryPath(repo)
  const document = await readRegistry(repo)
  const projectPath = toPosix(path.resolve(projectDir))
  const name = path.basename(projectPath) || projectPath
  const repoPath = toPosix(path.resolve(repo))
  const seen = timestamp(now)
  const key = keyOf(projectPath)
  const existing = document.projects.find((item) => keyOf(item.path) === key)
  if (existing === undefined) {
    document.projects.push({
      path: projectPath,
      name,
      hnflow_repo: repoPath,
      first_seen: seen,
      last_seen: seen,
    })
  } else {
    existing.name = name
    existing.hnflow_repo = repoPath
    existing.last_seen = seen
  }
  document.projects.sort((left, right) => keyOf(left.path).localeCompare(keyOf(right.path)))
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`
  try {
    await writeFile(temporary, `${JSON.stringify(document, null, 2)}\n`, 'utf8')
    await rename(temporary, file)
  } finally {
    await rm(temporary, { force: true }).catch(() => {})
  }
  return { ok: true, file, project: projectPath, last_seen: seen }
}

/**
 * Small JSON-file helpers shared by every store in the plugin.
 *
 * These were once the tail of an asset library; the library is gone (flows are
 * capability-group content now), the file handling stayed.
 */

import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { HnflowError } from './errors.js'

/**
 * Cheap shape check for a flow definition object.
 * @param {unknown} definition - candidate definition.
 * @returns {string[]} problems; empty means it looks like a definition.
 */
export function definitionProblems(definition) {
  if (definition === null || typeof definition !== 'object' || Array.isArray(definition)) return ['definition must be a JSON object']
  const source = /** @type {Record<string, any>} */ (definition)
  const problems = []
  const flow = source.flow
  if (flow === null || typeof flow !== 'object' || Array.isArray(flow)) problems.push('definition.flow must be an object')
  else {
    if (typeof flow.id !== 'string' || flow.id.length === 0) problems.push('definition.flow.id must be a non-empty string')
    if (typeof flow.name !== 'string' || flow.name.trim().length === 0) problems.push('definition.flow.name must be a non-empty string')
  }
  if (!Array.isArray(source.nodes) || source.nodes.length === 0) problems.push('definition.nodes must be a non-empty array')
  if (!Array.isArray(source.edges)) problems.push('definition.edges must be an array')
  return problems
}

/**
 * Normalize a folder-ish input into a relative `/`-separated path.
 *
 * Folders are presentation metadata and a path fragment at the same time, so
 * the two failure modes that matter are traversal (`..`) and absolute paths.
 * Backslashes are accepted because Windows callers naturally produce them.
 * @param {unknown} value - folder, possibly empty or undefined.
 * @returns {string} normalized `/`-separated relative folder ('' for root).
 * @throws {HnflowError} `folder-invalid` on traversal or an absolute path.
 */
export function normalizeFolder(value) {
  const raw = String(value ?? '').trim().replace(/\\/gu, '/')
  if (raw.length === 0) return ''
  if (raw.startsWith('/') || /^[a-zA-Z]:/u.test(raw)) {
    throw new HnflowError('folder-invalid', `folder must be relative: ${raw}`)
  }
  const parts = raw.split('/').filter((part) => part.length > 0)
  if (parts.some((part) => part === '.' || part === '..')) {
    throw new HnflowError('folder-invalid', `folder must not contain "." or "..": ${raw}`)
  }
  return parts.join('/')
}

/**
 * Force the definition's own identity to match the name/id it is written under.
 * @param {unknown} definition - candidate definition.
 * @param {string} id - flow id.
 * @param {string} name - flow display name.
 * @returns {Record<string, any>} definition with `flow.id`/`flow.name` set.
 */
export function withFlowIdentity(definition, id, name) {
  const source = /** @type {Record<string, any>} */ (definition)
  const flow = source.flow !== null && typeof source.flow === 'object' && !Array.isArray(source.flow) ? source.flow : {}
  return {
    ...source,
    schemaVersion: Number.isInteger(source.schemaVersion) ? source.schemaVersion : 2,
    flow: {
      ...flow,
      id,
      name: typeof name === 'string' && name.trim().length > 0 ? name : typeof flow.name === 'string' ? flow.name : '',
    },
  }
}

/**
 * Write JSON atomically: temp file in the same directory, then rename.
 * @param {string} filePath - destination.
 * @param {unknown} value - JSON payload.
 * @returns {Promise<void>} resolves once the rename completed.
 */
export async function writeJson(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true })
  const temp = `${filePath}.tmp-${randomUUID().slice(0, 8)}`
  await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  await rename(temp, filePath)
}

/**
 * Read JSON, treating a missing file as null.
 * @param {string} filePath - source.
 * @returns {Promise<any | null>} parsed value or null.
 */
export async function readJsonOrNull(filePath) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'))
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

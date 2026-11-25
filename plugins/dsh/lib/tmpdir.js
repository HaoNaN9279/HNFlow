/**
 * The workspace scratch directory: `<cwd>/.hnflow/tmp`.
 *
 * Temp content is deletable at any time and never carries truth (ADR-0008). This
 * module is the plugin-side counterpart of `hnflow-stack tmp`: same layout, same
 * guards (links are skipped, paths must stay inside the scratch root, a busy
 * entry is reported instead of aborting the sweep).
 */

import { lstat, readdir, realpath, rm } from 'node:fs/promises'
import path from 'node:path'

/** Directory that holds workspace state. */
export const SCRATCH_DIR = '.hnflow'
/** Name of the scratch directory inside the state directory. */
export const SCRATCH_NAME = 'tmp'

/**
 * Absolute scratch root of a workspace.
 * @param {string} cwd - workspace directory.
 * @returns {string} absolute path.
 */
export function scratchRoot(cwd) {
  return path.join(path.resolve(cwd), SCRATCH_DIR, SCRATCH_NAME)
}

/**
 * `lstat` that answers null instead of throwing.
 * @param {string} target - path.
 * @returns {Promise<import('node:fs').Stats | null>} stats.
 */
async function statOrNull(target) {
  try {
    return await lstat(target)
  } catch {
    return null
  }
}

/**
 * Count the files and bytes under one entry, following no links.
 * @param {string} target - entry path.
 * @returns {Promise<{files: number, bytes: number, newest: string | null}>} totals.
 */
async function measure(target) {
  const stats = await statOrNull(target)
  if (stats === null) return { files: 0, bytes: 0, newest: null }
  if (!stats.isDirectory()) return { files: 1, bytes: stats.size, newest: stats.mtime.toISOString() }
  let files = 0
  let bytes = 0
  let newest = null
  const pending = [target]
  while (pending.length > 0) {
    const dir = pending.pop()
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isSymbolicLink()) continue
      if (entry.isDirectory()) {
        pending.push(full)
        continue
      }
      if (!entry.isFile()) continue
      const child = await statOrNull(full)
      if (child === null) continue
      files += 1
      bytes += child.size
      if (newest === null || child.mtime > newest) newest = child.mtime
    }
  }
  return { files, bytes, newest: newest === null ? null : newest.toISOString() }
}

/**
 * Describe the scratch directory without changing it.
 * @param {string} cwd - workspace directory.
 * @returns {Promise<Record<string, any>>} document.
 */
export async function scanTmp(cwd) {
  const root = scratchRoot(cwd)
  const document = { root, exists: (await statOrNull(root))?.isDirectory() === true, entries: [], files: 0, bytes: 0 }
  if (!document.exists) return document
  let names = []
  try {
    names = (await readdir(root)).sort()
  } catch {
    return document
  }
  for (const name of names) {
    const full = path.join(root, name)
    const stats = await statOrNull(full)
    if (stats === null) continue
    const link = stats.isSymbolicLink()
    const totals = await measure(full)
    document.entries.push({ name, kind: stats.isDirectory() && !link ? 'dir' : 'file', link, ...totals })
    document.files += totals.files
    document.bytes += totals.bytes
  }
  return document
}

/**
 * Remove every scratch entry, or list what would be removed.
 * @param {string} cwd - workspace directory.
 * @param {{apply?: boolean}} [options] - `apply: true` deletes.
 * @returns {Promise<Record<string, any>>} document.
 */
export async function cleanTmp(cwd, options = {}) {
  const apply = options.apply === true
  const root = scratchRoot(cwd)
  const document = { root, exists: (await statOrNull(root))?.isDirectory() === true, dryRun: !apply, deleted: [], skipped: [], files: 0, bytes: 0 }
  if (!document.exists) return document
  const realRoot = await realpath(root).catch(() => root)
  let names = []
  try {
    names = (await readdir(root)).sort()
  } catch {
    return document
  }
  for (const name of names) {
    const full = path.join(root, name)
    const stats = await statOrNull(full)
    if (stats === null) continue
    const real = await realpath(full).catch(() => path.resolve(full))
    if (stats.isSymbolicLink() || !(real === realRoot || real.startsWith(realRoot + path.sep))) {
      document.skipped.push({ name, reason: 'link' })
      continue
    }
    const totals = await measure(full)
    if (!apply) {
      document.deleted.push(name)
      document.files += totals.files
      document.bytes += totals.bytes
      continue
    }
    try {
      await rm(full, { recursive: true, force: false, maxRetries: 2 })
    } catch (error) {
      document.skipped.push({ name, reason: `busy: ${error?.message ?? String(error)}` })
      continue
    }
    document.deleted.push(name)
    document.files += totals.files
    document.bytes += totals.bytes
  }
  return document
}

/**
 * Render a scan for people.
 * @param {Record<string, any>} document - scan document.
 * @returns {string} text.
 */
export function formatTmpScan(document) {
  const lines = [`scratch: ${document.root}`]
  if (!document.exists) return [...lines, 'does not exist (nothing to clean)'].join('\n')
  if (document.entries.length === 0) return [...lines, 'empty'].join('\n')
  for (const entry of document.entries) {
    const link = entry.link ? ' (link)' : ''
    const newest = entry.newest === null ? '' : `, newest ${entry.newest}`
    lines.push(`- ${entry.name}${link}: ${entry.files} file(s), ${entry.bytes} B${newest}`)
  }
  lines.push(`total: ${document.files} file(s), ${document.bytes} B`)
  return lines.join('\n')
}

/**
 * Render a clean for people.
 * @param {Record<string, any>} document - clean document.
 * @returns {string} text.
 */
export function formatTmpClean(document) {
  if (!document.exists) return `scratch: ${document.root}\ndoes not exist (nothing to clean)`
  if (document.deleted.length === 0 && document.skipped.length === 0) return `scratch: ${document.root}\nempty`
  const verb = document.dryRun ? 'would delete' : 'deleted'
  const lines = [`scratch: ${document.root}`, `${verb}: ${document.deleted.length} entr(y/ies), ${document.files} file(s), ${document.bytes} B`]
  for (const name of document.deleted) lines.push(`- ${name}`)
  for (const entry of document.skipped) lines.push(`- skipped ${entry.name}: ${entry.reason}`)
  if (document.dryRun) lines.push('call again with yes=true to delete')
  return lines.join('\n')
}

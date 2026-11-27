/**
 * Resident module defaults.
 *
 * These are implementation limits, not user preferences: the ledger keeps the
 * same caps even when the resident row is configured differently. Context
 * thresholds arrive with the archive work and are deliberately absent here.
 */

import path from 'node:path'

import { dshHome } from '../paths.js'

export const RESIDENT_DEFAULTS = Object.freeze({
  /** Dispatches that may run at once. */
  maxParallel: 3,
  /** A brief is one dispatch payload, not a transcript. */
  briefMaxChars: 2000,
  /** Reports are summaries; the task card keeps the detail. */
  reportMaxLines: 5,
  /** One wake per task per debounce window. */
  debounceMs: 60_000,
  /** A worker that never settles is reported instead of occupying a slot forever. */
  dispatchTimeoutMs: 30 * 60_000,
  /** Ledger events retained per task. */
  maxEvents: 50,
  /** One memory read returns at most this many bytes. */
  memoryReadBytes: 2048,
  /** The segment-start user summary is capped this small. */
  memorySummaryBytes: 1536,
})

/**
 * The resident ledger root.
 * @param {{residentDir?: string}} config - plugin config.
 * @returns {string} absolute path.
 */
export function residentRoot(config) {
  const explicit = typeof config?.residentDir === 'string' ? config.residentDir.trim() : ''
  return explicit.length > 0 ? path.resolve(explicit) : path.join(dshHome(), 'resident')
}

/**
 * The memory root.
 *
 * Precedence: environment, then plugin config, then `<residentRoot>/memory`.
 * The environment variable is the escape hatch for tests and headless hosts;
 * the plugin setting is what the options page will write in P3.
 * @param {{residentDir?: string, memoryDir?: string}} config - plugin config.
 * @param {Record<string, string | undefined>} [env] - environment.
 * @returns {string} absolute path.
 */
export function memoryRoot(config, env = process.env) {
  const fromEnv = typeof env?.DSH_RESIDENT_MEMORY_DIR === 'string' ? env.DSH_RESIDENT_MEMORY_DIR.trim() : ''
  const explicit = fromEnv.length > 0 ? fromEnv : (typeof config?.memoryDir === 'string' ? config.memoryDir.trim() : '')
  return explicit.length > 0 ? path.resolve(explicit) : path.join(residentRoot(config), 'memory')
}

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
  /** The injected user summary is capped this small. */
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

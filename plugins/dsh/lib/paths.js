/**
 * Filesystem layout shared by the stores.
 *
 * Flows are capability-group content: they live in the repository or in the
 * project's `.hnflow/groups/`, never in a plugin-owned library. Only the
 * degraded run store and the workspace state directory need paths here.
 */

import os from 'node:os'
import path from 'node:path'

/**
 * The DSH home directory.
 * @returns {string} absolute path.
 */
export function dshHome() {
  const explicit = typeof process.env.DSH_HOME === 'string' ? process.env.DSH_HOME.trim() : ''
  return explicit.length > 0 ? path.resolve(explicit) : path.join(os.homedir(), '.dsh')
}

/**
 * The degraded file-store root.
 * @param {{stateDir?: string}} config - plugin config.
 * @returns {string} absolute path.
 */
export function stateDirectory(config) {
  const explicit = typeof config?.stateDir === 'string' ? config.stateDir.trim() : ''
  return explicit.length > 0 ? path.resolve(explicit) : path.join(dshHome(), 'hnflow', 'state')
}

/**
 * The workspace state directory (`.hnflow` by default).
 * @param {string} cwd - workspace root.
 * @param {{workspaceDir?: string}} config - plugin config.
 * @returns {string} absolute path.
 */
export function stateDir(cwd, config) {
  const name = typeof config?.workspaceDir === 'string' && config.workspaceDir.length > 0 ? config.workspaceDir : '.hnflow'
  return path.join(path.resolve(cwd), name)
}

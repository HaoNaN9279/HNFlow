/**
 * Resident settings: the small user-editable document behind the settings page.
 *
 * The file lives beside the ledger, never inside the memory tree. It stores only
 * choices the human made; defaults stay in code so an empty file is valid.
 */

import { constants, readFileSync, statSync } from 'node:fs'
import { access, mkdir, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

/** Fields the settings page owns. */
export const RESIDENT_SETTING_FIELDS = Object.freeze(['workspaceDir', 'memoryDir', 'allowInRepo'])

/** Default Zeus workspace root when neither settings nor config names one. */
export const DEFAULT_ZEUS_WORKSPACE = 'd:/workspace/DSHworkspace/'

/**
 * Create the resident settings store.
 * @param {{
 *   root: string,
 *   fallbackWorkspaceDir?: string,
 *   fallbackMemoryDir?: string,
 *   env?: Record<string, string | undefined>,
 *   logger?: Record<string, any>,
 * }} options - wiring.
 * @returns {Record<string, any>} settings API.
 */
export function createResidentSettings(options) {
  const root = path.resolve(options.root)
  const env = options.env ?? process.env
  const fallbackWorkspace = typeof options.fallbackWorkspaceDir === 'string' && options.fallbackWorkspaceDir.trim().length > 0
    ? options.fallbackWorkspaceDir.trim()
    : DEFAULT_ZEUS_WORKSPACE
  const fallback = typeof options.fallbackMemoryDir === 'string' ? options.fallbackMemoryDir.trim() : ''
  const logger = options.logger ?? {}
  const file = path.join(root, 'config.json')
  /** @type {Record<string, any> | null} */
  let memory = null

  /**
   * Read the persisted document without creating it.
   * @returns {{memoryDir: string, allowInRepo: boolean}} stored values.
   */
  const readSync = () => {
    try {
      const text = readFileSync(file, 'utf8')
      const parsed = JSON.parse(text)
      return normalize(parsed)
    } catch (error) {
      if (/** @type {any} */ (error)?.code !== 'ENOENT') {
        logger.warn?.('resident: cannot read settings; using defaults: %o', error)
      }
      return { workspaceDir: '', memoryDir: '', allowInRepo: false }
    }
  }

  /**
   * The active Zeus workspace root, in precedence order.
   * @returns {{dir: string, source: 'settings' | 'config' | 'default'}} choice.
   */
  const chooseWorkspace = () => {
    const stored = readSync().workspaceDir
    if (stored.length > 0) return { dir: path.resolve(stored), source: 'settings' }
    return { dir: path.resolve(fallbackWorkspace), source: fallbackWorkspace === DEFAULT_ZEUS_WORKSPACE ? 'default' : 'config' }
  }

  /**
   * The active memory directory, in precedence order.
   * @returns {{dir: string, source: 'env' | 'settings' | 'config' | 'default', envOverride: boolean}} choice.
   */
  const choose = () => {
    const fromEnv = typeof env?.DSH_RESIDENT_MEMORY_DIR === 'string' ? env.DSH_RESIDENT_MEMORY_DIR.trim() : ''
    if (fromEnv.length > 0) {
      return { dir: path.resolve(fromEnv), source: 'env', envOverride: true }
    }
    const stored = readSync().memoryDir
    if (stored.length > 0) return { dir: path.resolve(stored), source: 'settings', envOverride: false }
    if (fallback.length > 0) return { dir: path.resolve(fallback), source: 'config', envOverride: false }
    return { dir: path.join(chooseWorkspace().dir, 'zeus', 'memory'), source: 'default', envOverride: false }
  }

  /**
   * The public view of the current choices.
   * @returns {Record<string, any>} view.
   */
  const current = () => {
    const stored = readSync()
    const active = choose()
    const workspace = chooseWorkspace()
    return {
      workspaceDir: stored.workspaceDir,
      workspaceDirEffective: workspace.dir,
      workspaceDirSource: workspace.source,
      zeusDir: path.join(workspace.dir, 'zeus'),
      memoryDir: stored.memoryDir,
      allowInRepo: stored.allowInRepo,
      residentDir: root,
      memoryDirEffective: active.dir,
      memoryDirSource: active.source,
      envOverride: active.envOverride,
    }
  }

  /**
   * Persist and apply a patch.
   * @param {Record<string, any>} patch - memoryDir and/or allowInRepo.
   * @returns {Promise<Record<string, any>>} updated view.
   */
  const save = async (patch) => {
    if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
      throw coded('settings-invalid', 'the settings body must be an object')
    }
    const keys = Object.keys(patch)
    if (keys.length === 0) throw coded('field-required', 'at least one setting is required')
    for (const key of keys) {
      if (!RESIDENT_SETTING_FIELDS.includes(key)) throw coded('settings-invalid', `unknown setting ${key}`)
    }
    const stored = readSync()
    const next = { ...stored }
    if (Object.hasOwn(patch, 'workspaceDir')) {
      if (typeof patch.workspaceDir !== 'string') throw coded('settings-invalid', 'workspaceDir must be a string')
      const value = patch.workspaceDir.trim()
      if (value.includes('\0')) throw coded('workspace-dir-invalid', 'workspaceDir contains a NUL byte')
      if (value.length > 0 && !path.isAbsolute(value)) {
        throw coded('workspace-dir-invalid', 'workspaceDir must be an absolute path')
      }
      next.workspaceDir = value
    }
    if (Object.hasOwn(patch, 'memoryDir')) {
      if (typeof patch.memoryDir !== 'string') throw coded('settings-invalid', 'memoryDir must be a string')
      const value = patch.memoryDir.trim()
      if (value.includes('\0')) throw coded('memory-dir-invalid', 'memoryDir contains a NUL byte')
      if (value.length > 0 && !path.isAbsolute(value)) {
        throw coded('memory-dir-invalid', 'memoryDir must be an absolute path')
      }
      next.memoryDir = value
    }
    if (Object.hasOwn(patch, 'allowInRepo')) {
      if (typeof patch.allowInRepo !== 'boolean') throw coded('settings-invalid', 'allowInRepo must be a boolean')
      next.allowInRepo = patch.allowInRepo
    }
    const workspaceDir = next.workspaceDir.length > 0
      ? path.resolve(next.workspaceDir)
      : path.resolve(fallbackWorkspace)
    try {
      await mkdir(workspaceDir, { recursive: true })
      await access(workspaceDir, constants.W_OK)
    } catch (error) {
      throw coded('workspace-dir-not-writable', `workspaceDir is not writable: ${workspaceDir}`, error)
    }
    const zeusDir = path.join(workspaceDir, 'zeus')
    for (const name of ['work', 'tmp', 'memory']) {
      await mkdir(path.join(zeusDir, name), { recursive: true })
    }
    const fromEnv = typeof env?.DSH_RESIDENT_MEMORY_DIR === 'string' ? env.DSH_RESIDENT_MEMORY_DIR.trim() : ''
    const active = fromEnv.length > 0
      ? path.resolve(fromEnv)
      : next.memoryDir.length > 0
        ? path.resolve(next.memoryDir)
        : fallback.length > 0
          ? path.resolve(fallback)
          : path.join(zeusDir, 'memory')
    if (next.memoryDir.length > 0 && fromEnv.length === 0) {
      const repo = findRepository(active)
      if (repo !== null && !next.allowInRepo) {
        throw coded('repo-opt-in-required', `memoryDir is inside the repository ${repo}; set allowInRepo to true`)
      }
      await ensureWritable(active)
    }
    await mkdir(root, { recursive: true })
    const temporary = `${file}.tmp-${randomUUID().slice(0, 8)}`
    await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
    await rename(temporary, file)
    if (memory !== null && typeof memory.setRoot === 'function') {
      await memory.setRoot(active)
    }
    return current()
  }

  /**
   * Bind the live memory surface so a save applies without a restart.
   * @param {Record<string, any>} instance - memory API.
   * @returns {void}
   */
  const attach = (instance) => {
    memory = instance
  }

  return {
    file,
    readSync,
    current,
    save,
    attach,
    /** Absolute memory directory for startup. */
    memoryDir: () => choose().dir,
  }
}

/**
 * Normalize an on-disk document, ignoring wrong types instead of failing open.
 * @param {unknown} value - parsed JSON.
 * @returns {{workspaceDir: string, memoryDir: string, allowInRepo: boolean}} normalized.
 */
function normalize(value) {
  const record = value !== null && typeof value === 'object' ? /** @type {Record<string, any>} */ (value) : {}
  return {
    workspaceDir: typeof record.workspaceDir === 'string' ? record.workspaceDir.trim() : '',
    memoryDir: typeof record.memoryDir === 'string' ? record.memoryDir.trim() : '',
    allowInRepo: record.allowInRepo === true,
  }
}

/**
 * Find the nearest ancestor carrying `.git`.
 * @param {string} dir - absolute directory candidate (may not exist).
 * @returns {string | null} repository root.
 */
function findRepository(dir) {
  let current = path.resolve(dir)
  for (;;) {
    try {
      statSync(path.join(current, '.git'))
      return current
    } catch {
      // keep walking
    }
    const parent = path.dirname(current)
    if (parent === current) return null
    current = parent
  }
}

/**
 * Create and probe a memory directory before it is saved.
 * @param {string} dir - absolute directory.
 * @returns {Promise<void>} resolves when writable.
 */
async function ensureWritable(dir) {
  try {
    await mkdir(dir, { recursive: true })
    await access(dir, constants.W_OK)
  } catch (error) {
    throw coded('memory-dir-not-writable', `memoryDir is not writable: ${dir}`, error)
  }
}

/**
 * Build a coded error.
 * @param {string} code - stable code.
 * @param {string} message - human message.
 * @param {unknown} [cause] - underlying failure.
 * @returns {Error} error.
 */
function coded(code, message, cause) {
  const error = Object.assign(new Error(message), { code })
  if (cause !== undefined) error.cause = cause
  return error
}

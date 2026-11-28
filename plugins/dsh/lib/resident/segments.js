/**
 * Segment switching for the resident conversation.
 *
 * Archiving snapshots the current segment. A new resident session then carries
 * the previous summary and the open tasks forward; the caller (the history tab)
 * opens it in the main view. Automatic threshold switching is a later task.
 */

import { randomUUID } from 'node:crypto'
import { mkdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

/** Compare workspace paths with the platform's case rules. */
function samePath(left, right) {
  const normalize = process.platform === 'win32'
    ? (value) => path.resolve(value).toLowerCase()
    : (value) => path.resolve(value)
  return normalize(left) === normalize(right)
}

/**
 * Build a coded error.
 * @param {string} code - stable code.
 * @param {string} message - human message.
 * @returns {Error} error.
 */
function coded(code, message) {
  return Object.assign(new Error(message), { code })
}

/**
 * Whether a path is an existing directory.
 * @param {string} target - candidate path.
 * @returns {boolean} true for a directory.
 */
function directoryExists(target) {
  try {
    return statSync(target).isDirectory()
  } catch {
    return false
  }
}

/** Statuses that still need the resident's attention in the next segment. */
const OPEN_STATUSES = new Set(['queued', 'running', 'waiting', 'blocked'])

/**
 * One-line, bounded text from a message.
 * @param {{text?: string}} message - archived message.
 * @returns {string} collapsed text.
 */
function oneLine(message) {
  return String(message?.text ?? '').replaceAll(/\s+/gu, ' ').trim()
}

/**
 * Compose the seed for the new segment. Open tasks come before the recent
 * messages so the length cap never drops the work that still needs attention.
 * @param {{id:number,summary:string,items:Array<{role:string,text:string}>}} epoch - archived segment.
 * @param {Array<{id:string,title:string,status:string}>} tasks - open tasks.
 * @returns {string} bounded seed text.
 */
export function segmentSeed(epoch, tasks) {
  const lines = [`上一段 #${epoch.id} 摘要：${String(epoch.summary ?? '').slice(0, 180)}`]
  if (tasks.length > 0) {
    lines.push('未结任务：')
    for (const task of tasks.slice(0, 5)) {
      lines.push(`${task.id} [${task.status}] ${oneLine({ text: task.title }).slice(0, 80)}`)
    }
  }
  const recent = Array.isArray(epoch.items) ? epoch.items.slice(-6) : []
  for (const message of recent) {
    lines.push(`${message.role === 'user' ? '你' : '常驻'}：${oneLine(message).slice(0, 60)}`)
  }
  return lines.join('\n').slice(0, 1200)
}

/**
 * Create the segment switcher.
 * @param {{
 *   epochs: {archive: Function},
 *   store: {listTasks: Function},
 *   agents: () => Record<string, any> | undefined,
 *   agentPresets: () => Record<string, any> | undefined,
 *   agentDefaultModel: () => Record<string, any> | undefined,
 *   workspaces: () => Record<string, any> | undefined,
 *   loadUserMessage: () => Promise<Function> | Function,
 *   residentDir?: string | (() => string),
 *   defaultCwd?: string | (() => string),
 *   logger?: Record<string, any>,
 * }} options - dependencies.
 * @returns {{
 *   create: (input: {sessionId: string, cwd?: string}) => Promise<Record<string, any>>,
 *   bootstrap: (input?: {sessionId?: string, cwd?: string}) => Promise<Record<string, any>>,
 * }} switcher.
 */
export function createResidentSegments(options) {
  const {
    epochs,
    store,
    agents,
    agentPresets,
    agentDefaultModel,
    workspaces,
    workspaceRegistry,
    loadUserMessage,
    residentDir,
    defaultCwd,
    logger,
  } = options
  /**
   * Archive the current segment and start a new resident session.
   * @param {{sessionId: string, cwd?: string}} input - displayed session and optional cwd.
   * @returns {Promise<{epoch: Record<string, any>, sessionId: string, seeded: boolean}>} result.
   */
  const create = async (input) => {
    if (typeof input?.sessionId !== 'string' || input.sessionId.trim().length === 0) {
      throw coded('field-required', 'sessionId is required')
    }
    const epoch = await epochs.archive(input.sessionId)
    const registry = typeof agents === 'function' ? agents() : agents
    if (registry === undefined || registry === null || typeof registry.create !== 'function') {
      throw coded('agents-unavailable', 'the host cannot create a resident session')
    }
    const presets = typeof agentPresets === 'function' ? agentPresets() : agentPresets
    if (presets === undefined || presets === null || typeof presets.mount !== 'function') {
      throw coded('preset-unavailable', 'the host cannot mount the resident preset')
    }
    const supplied = typeof input.cwd === 'string' && input.cwd.length > 0 ? input.cwd : ''
    let current
    if (supplied.length === 0) {
      try {
        current = registry.get?.(input.sessionId)
      } catch (error) {
        logger?.warn?.('hnflow: cannot read the current resident session: %o', error)
        throw coded('segment-failed', 'the host cannot read the current resident session')
      }
    }
    const cwd = supplied || current?.session?.header?.cwd || current?.session?.cwd
    if (typeof cwd !== 'string' || cwd.length === 0) {
      throw coded('cwd-missing', 'the host returned no working directory for the next segment')
    }
    const defaults = typeof agentDefaultModel === 'function' ? agentDefaultModel() : agentDefaultModel
    let selection
    try {
      selection = defaults?.currentSelection?.()
    } catch (error) {
      logger?.warn?.('hnflow: cannot read the default model for the next resident session: %o', error)
      throw coded('model-unavailable', 'the host cannot read its default model')
    }
    if (typeof selection?.provider !== 'string' || selection.provider.length === 0
      || typeof selection?.model !== 'string' || selection.model.length === 0) {
      throw coded('model-unavailable', 'the host has no default model for the next resident session')
    }
    const agentOptions = {
      get provider() { return defaults.currentSelection().provider },
      get model() { return defaults.currentSelection().model },
      get reasoningEffort() { return defaults.currentSelection().reasoningEffort },
    }
    const sessionId = `session-${randomUUID()}`
    let handle
    try {
      handle = await registry.create({
        sessionId,
        agentOptions,
        meta: { cwd, agentPreset: 'resident' },
        setup: async (agentCtx) => { await presets.mount(agentCtx, 'resident') },
      })
    } catch (error) {
      logger?.warn?.('hnflow: cannot create the next resident segment: %o', error)
      if (String(error?.code ?? '') === 'agent-preset/not-found') {
        throw coded('preset-unavailable', 'the host cannot mount the resident preset')
      }
      throw coded('segment-failed', 'the host rejected the new resident session')
    }
    const agent = handle?.agent
    if (agent === undefined || typeof agent.id !== 'string' || agent.id.length === 0) {
      throw coded('segment-failed', 'the host returned no session id')
    }
    try {
      const workspace = (typeof workspaces === 'function' ? workspaces() : workspaces)
        ?.list?.()
        ?.find((item) => typeof item?.path === 'string' && samePath(item.path, cwd))
      if (typeof workspace?.attachSession === 'function') await workspace.attachSession(agent.id)
    } catch (error) {
      logger?.warn?.('hnflow: cannot attach the next resident segment to its workspace: %o', error)
    }
    const tasks = []
    try {
      for (const task of await store.listTasks()) {
        if (OPEN_STATUSES.has(task.status)) tasks.push(task)
      }
    } catch (error) {
      logger?.warn?.('hnflow: cannot read the open tasks for the next segment: %o', error)
    }
    const seed = segmentSeed(epoch, tasks)
    let seeded = false
    try {
      const createMessage = await loadUserMessage()
      if (typeof agent.inject === 'function' && typeof createMessage === 'function') {
        agent.inject(createMessage({
          content: [{ type: 'text', text: `[新段开始]\n${seed}` }],
          source: { kind: 'user' },
        }))
        seeded = true
      }
    } catch (error) {
      logger?.warn?.('hnflow: cannot seed the next resident segment: %o', error)
    }
    return { epoch, sessionId: agent.id, seeded }
  }

  /**
   * Choose a directory without creating paths the user did not ask for.
   * @param {string | undefined} inputCwd - explicit request.
   * @param {Record<string, any> | undefined} prior - session being replaced or reused.
   * @returns {string} absolute directory.
   */
  const chooseBootstrapCwd = (inputCwd, prior) => {
    if (inputCwd !== undefined) {
      if (typeof inputCwd !== 'string' || inputCwd.trim().length === 0
        || !path.isAbsolute(inputCwd) || !directoryExists(inputCwd)) {
        throw coded('cwd-invalid', 'cwd must be an existing absolute directory')
      }
      return path.resolve(inputCwd)
    }
    const priorCwd = prior?.session?.header?.cwd ?? prior?.session?.cwd
    if (typeof priorCwd === 'string' && path.isAbsolute(priorCwd) && directoryExists(priorCwd)) {
      return path.resolve(priorCwd)
    }
    const configured = typeof residentDir === 'function' ? residentDir() : residentDir
    if (typeof configured === 'string' && configured.length > 0) {
      const target = path.resolve(configured)
      if (directoryExists(target)) return target
      try {
        mkdirSync(target, { recursive: true })
        return target
      } catch (error) {
        logger?.warn?.('hnflow: cannot create the resident directory: %o', error)
      }
    }
    const fallback = typeof defaultCwd === 'function' ? defaultCwd() : defaultCwd
    if (typeof fallback === 'string' && fallback.length > 0) return fallback
    return homedir()
  }

  /**
   * Find or create the workspace for a session cwd and make the session a member.
   *
   * A blank conversation only enables its composer when the Session belongs to
   * a Workspace. Creating the Agent alone leaves it unlisted, so the host would
   * still show the workspace picker. Attachment validates the stored cwd and is
   * a no-op when the session is already a member.
   * @param {string} cwd - canonical session directory.
   * @param {string} sessionId - session to attach.
   * @returns {Promise<Record<string, any>>} the owning workspace.
   */
  const ensureWorkspace = async (cwd, sessionId) => {
    const registry = typeof workspaceRegistry === 'function' ? workspaceRegistry() : workspaceRegistry
    if (registry === undefined || registry === null
      || typeof registry.resolveByPath !== 'function' || typeof registry.create !== 'function') {
      throw coded('workspace-unavailable', 'the host cannot place the resident session in a workspace')
    }
    let workspace
    try {
      workspace = await registry.resolveByPath(cwd)
    } catch (error) {
      logger?.warn?.('hnflow: cannot resolve the workspace for the Zeus session: %o', error)
      throw coded('workspace-unavailable', 'the host cannot resolve a workspace for the resident session')
    }
    if (workspace === undefined) {
      try {
        workspace = await registry.create(cwd)
      } catch (error) {
        logger?.warn?.('hnflow: cannot create the workspace for the Zeus session: %o', error)
        throw coded('workspace-unavailable', 'the host cannot create a workspace for the resident session')
      }
    }
    let attached = false
    try {
      attached = Array.isArray(workspace?.sessionIds) && workspace.sessionIds.includes(sessionId)
    } catch (error) {
      logger?.warn?.('hnflow: cannot inspect the Zeus workspace membership: %o', error)
    }
    if (!attached) {
      if (typeof workspace?.attachSession !== 'function') {
        throw coded('workspace-attach-failed', 'the host workspace cannot attach the resident session')
      }
      try {
        await workspace.attachSession(sessionId)
      } catch (error) {
        logger?.warn?.('hnflow: cannot attach the Zeus session to its workspace: %o', error)
        throw coded('workspace-attach-failed', 'the host could not attach the resident session to its workspace')
      }
    }
    return workspace
  }

  /**
   * Open the latest resident session or create one without a workspace.
   * @param {{sessionId?: string, cwd?: string}} input - optional session and cwd.
   * @returns {Promise<{sessionId: string, created: boolean, cwd: string}>} result.
   */
  const runBootstrap = async (input) => {
    const registry = typeof agents === 'function' ? agents() : agents
    if (registry === undefined || registry === null
      || (typeof registry.get !== 'function' && typeof registry.create !== 'function')) {
      throw coded('agents-unavailable', 'the host cannot open or create a resident session')
    }
    const presets = typeof agentPresets === 'function' ? agentPresets() : agentPresets
    const sessionId = typeof input?.sessionId === 'string' ? input.sessionId.trim() : ''
    let hintedCwd
    if (input?.cwd !== undefined) {
      try {
        hintedCwd = chooseBootstrapCwd(input.cwd, undefined)
      } catch (error) {
        if (sessionId.length === 0) throw error
        logger?.warn?.('hnflow: ignoring the stale cwd of an existing Zeus session: %o', error)
      }
    }
    let prior
    if (sessionId.length > 0) {
      try {
        prior = registry.get?.(sessionId)
      } catch (error) {
        logger?.warn?.('hnflow: cannot read the resident session to reuse: %o', error)
      }
    }
    const priorCwd = prior?.session?.header?.cwd ?? prior?.session?.cwd
    const priorReusable = prior !== undefined
      && presets?.presetForSession?.(prior.session) === 'resident'
      && typeof priorCwd === 'string'
      && path.isAbsolute(priorCwd)
      && directoryExists(priorCwd)
    if (priorReusable) {
      const cwd = path.resolve(priorCwd)
      await ensureWorkspace(cwd, sessionId)
      return { sessionId, created: false, cwd }
    }
    if (prior !== undefined && presets?.presetForSession?.(prior.session) === 'resident') {
      logger?.warn?.('hnflow: the latest Zeus session cwd is gone; creating a new session')
    }
    if (sessionId.length > 0 && prior === undefined && hintedCwd !== undefined) {
      await ensureWorkspace(hintedCwd, sessionId)
      return { sessionId, created: false, cwd: hintedCwd }
    }
    if (sessionId.length > 0 && prior === undefined) {
      logger?.warn?.('hnflow: the requested Zeus session is not loaded and has no usable cwd; creating a new session')
    }
    if (typeof registry.create !== 'function') {
      throw coded('agents-unavailable', 'the host cannot create a resident session')
    }
    if (presets === undefined || presets === null || typeof presets.mount !== 'function') {
      throw coded('preset-unavailable', 'the host cannot mount the resident preset')
    }
    const cwd = chooseBootstrapCwd(hintedCwd, prior)
    const defaults = typeof agentDefaultModel === 'function' ? agentDefaultModel() : agentDefaultModel
    let selection
    try {
      selection = defaults?.currentSelection?.()
    } catch (error) {
      logger?.warn?.('hnflow: cannot read the default model for Zeus: %o', error)
      throw coded('model-unavailable', 'the host cannot read its default model')
    }
    if (typeof selection?.provider !== 'string' || selection.provider.length === 0
      || typeof selection?.model !== 'string' || selection.model.length === 0) {
      throw coded('model-unavailable', 'the host has no default model for Zeus')
    }
    const agentOptions = {
      get provider() { return defaults.currentSelection().provider },
      get model() { return defaults.currentSelection().model },
      get reasoningEffort() { return defaults.currentSelection().reasoningEffort },
    }
    let handle
    try {
      handle = await registry.create({
        sessionId: `session-${randomUUID()}`,
        agentOptions,
        meta: { cwd, agentPreset: 'resident' },
        setup: async (agentCtx) => { await presets.mount(agentCtx, 'resident') },
      })
    } catch (error) {
      logger?.warn?.('hnflow: cannot create the Zeus session: %o', error)
      if (String(error?.code ?? '') === 'agent-preset/not-found') {
        throw coded('preset-unavailable', 'the host cannot mount the resident preset')
      }
      throw coded('session-failed', 'the host rejected the new resident session')
    }
    const agent = handle?.agent
    if (agent === undefined || typeof agent.id !== 'string' || agent.id.length === 0) {
      throw coded('session-failed', 'the host returned no session id')
    }
    await ensureWorkspace(cwd, agent.id)
    return { sessionId: agent.id, created: true, cwd }
  }

  let pendingBootstrap = null
  /**
   * Share one in-flight bootstrap across concurrent clicks.
   * @param {{sessionId?: string, cwd?: string}} [input] - optional session and cwd.
   * @returns {Promise<{sessionId: string, created: boolean, cwd: string}>} result.
   */
  const bootstrap = (input = {}) => {
    if (pendingBootstrap !== null) return pendingBootstrap
    let promise
    promise = runBootstrap(input).finally(() => {
      if (pendingBootstrap === promise) pendingBootstrap = null
    })
    pendingBootstrap = promise
    return promise
  }

  return { create, bootstrap }
}

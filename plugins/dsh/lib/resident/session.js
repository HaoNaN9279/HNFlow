import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

const ZEUS_TITLE = 'Zeus'

/**
 * Build the Zeus session owner.
 *
 * The Zeus conversation is a regular resident session attached to one
 * DSHWorkspace. There is no segment or archive concept: reopening Zeus always
 * returns the same session for the configured workspace root.
 *
 * @param {{
 *   agents: () => Record<string, any> | undefined,
 *   agentPresets: () => Record<string, any> | undefined,
 *   agentDefaultModel: () => Record<string, any> | undefined,
 *   workspaceRegistry: () => Record<string, any> | undefined,
 *   sessionPersistence: () => Record<string, any> | undefined,
 *   sessionTitle: () => Record<string, any> | undefined,
 *   settings: {current: Function},
 *   logger?: Record<string, any>,
 * }} options - dependencies.
 * @returns {{ensure: (input?: {sessionId?: string}) => Promise<Record<string, any>>}} owner.
 */
export function createResidentSession(options) {
  const {
    agents,
    agentPresets,
    agentDefaultModel,
    workspaceRegistry,
    sessionPersistence,
    sessionTitle,
    settings,
    logger,
  } = options

  /**
   * Resolve the configured DSHWorkspace root and its zeus subdirectories.
   * @returns {{root: string, zeus: string}} directories.
   */
  const directories = () => {
    const view = settings.current()
    const root = view.workspaceDirEffective
    if (typeof root !== 'string' || root.length === 0 || !path.isAbsolute(root)) {
      throw coded('workspace-dir-invalid', 'the configured workspaceDir is not an absolute path')
    }
    return { root: path.resolve(root), zeus: path.join(path.resolve(root), 'zeus') }
  }

  /**
   * Create the workspace root and the fixed zeus subdirectories.
   * @param {string} root - workspace root.
   * @param {string} zeus - `<root>/zeus`.
   * @returns {void} resolves after mkdir.
   */
  const prepareDirectories = (root, zeus) => {
    try {
      mkdirSync(root, { recursive: true })
      for (const name of ['work', 'memory', 'tmp']) mkdirSync(path.join(zeus, name), { recursive: true })
    } catch (error) {
      throw coded('workspace-dir-not-writable', `cannot create the Zeus workspace under ${root}`, error)
    }
  }

  /**
   * Find or create the workspace for the configured root.
   * @param {string} root - canonical workspace root.
   * @returns {Promise<Record<string, any>>} workspace.
   */
  const ensureWorkspace = async (root) => {
    const registry = typeof workspaceRegistry === 'function' ? workspaceRegistry() : workspaceRegistry
    if (registry === undefined || registry === null || typeof registry.create !== 'function') {
      throw coded('workspace-unavailable', 'the host cannot open a workspace')
    }
    let workspace
    try {
      workspace = typeof registry.resolveByPath === 'function' ? await registry.resolveByPath(root) : undefined
      if (workspace === undefined || workspace === null) workspace = await registry.create(root)
    } catch (error) {
      logger?.warn?.('hnflow: cannot open the Zeus workspace: %o', error)
      throw coded('workspace-unavailable', 'the host cannot open the Zeus workspace', error)
    }
    return workspace
  }

  /**
   * Find the most recent persisted resident session rooted at cwd.
   * @param {string} cwd - canonical workspace root.
   * @returns {Promise<Record<string, any> | undefined>} persisted header.
   */
  const findSession = async (cwd) => {
    const persistence = typeof sessionPersistence === 'function' ? sessionPersistence() : sessionPersistence
    if (persistence === undefined || persistence === null || typeof persistence.list !== 'function') return undefined
    let snapshots
    try {
      snapshots = await persistence.list()
    } catch (error) {
      logger?.warn?.('hnflow: cannot list persisted sessions for Zeus: %o', error)
      return undefined
    }
    if (!Array.isArray(snapshots)) return undefined
    return snapshots
      .map(snapshot => snapshot?.header)
      .filter(header => header !== undefined
        && header.agentPreset === 'resident'
        && typeof header.id === 'string'
        && typeof header.cwd === 'string'
        && samePath(header.cwd, cwd))
      .sort((left, right) => Number(right.createdAt ?? 0) - Number(left.createdAt ?? 0))[0]
  }

  /**
   * Attach and pin a session, then pin its title when the agent is live.
   * @param {Record<string, any>} workspace - owning workspace.
   * @param {string} sessionId - resident session.
   * @param {Record<string, any> | undefined} session - live session.
   * @returns {Promise<void>} settles after attach, pin and rename.
   */
  const adopt = async (workspace, sessionId, session) => {
    const registry = typeof workspaceRegistry === 'function' ? workspaceRegistry() : workspaceRegistry
    if (registry === undefined || registry === null) {
      throw coded('workspace-unavailable', 'the host cannot pin the Zeus session')
    }
    let member = false
    try {
      member = Array.isArray(workspace.sessionIds) && workspace.sessionIds.includes(sessionId)
    } catch {
      // fall through to attach
    }
    if (!member) {
      if (typeof workspace.attachSession !== 'function') {
        throw coded('workspace-attach-failed', 'the workspace cannot attach the Zeus session')
      }
      try {
        await workspace.attachSession(sessionId)
      } catch (error) {
        logger?.warn?.('hnflow: cannot attach the Zeus session to its workspace: %o', error)
        throw coded('workspace-attach-failed', 'the workspace rejected the Zeus session', error)
      }
    }
    if (typeof registry.pinSession === 'function') {
      try {
        await registry.pinSession(sessionId)
      } catch (error) {
        logger?.warn?.('hnflow: cannot pin the Zeus session: %o', error)
        throw coded('workspace-pin-failed', 'the host cannot pin the Zeus session', error)
      }
    } else {
      throw coded('workspace-pin-failed', 'the host cannot pin the Zeus session')
    }
    if (session !== undefined) await pinTitle(session)
  }

  /**
   * Pin the title so automatic title generation cannot rename the entry.
   * @param {Record<string, any>} session - live resident session.
   * @returns {Promise<void>} settles after rename.
   */
  const pinTitle = async (session) => {
    const titles = typeof sessionTitle === 'function' ? sessionTitle() : sessionTitle
    if (titles === undefined || titles === null) return
    try {
      const current = titles.get?.(session)
      if (current?.title === ZEUS_TITLE) return
      if (typeof titles.rename === 'function') await titles.rename(session, ZEUS_TITLE)
    } catch (error) {
      logger?.warn?.('hnflow: cannot pin the Zeus title: %o', error)
    }
  }

  /**
   * Create a resident session rooted at cwd.
   * @param {string} cwd - workspace root.
   * @returns {Promise<Record<string, any>>} live agent.
   */
  const createSession = async (cwd) => {
    const registry = typeof agents === 'function' ? agents() : agents
    if (registry === undefined || registry === null || typeof registry.create !== 'function') {
      throw coded('agents-unavailable', 'the host cannot create a resident session')
    }
    const presets = typeof agentPresets === 'function' ? agentPresets() : agentPresets
    if (presets === undefined || presets === null || typeof presets.mount !== 'function') {
      throw coded('preset-unavailable', 'the host cannot mount the resident preset')
    }
    const defaults = typeof agentDefaultModel === 'function' ? agentDefaultModel() : agentDefaultModel
    let selection
    try {
      selection = defaults?.currentSelection?.()
    } catch (error) {
      throw coded('model-unavailable', 'the host cannot read its default model', error)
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
      if (String(error?.code ?? '') === 'agent-preset/not-found') {
        throw coded('preset-unavailable', 'the host cannot mount the resident preset', error)
      }
      logger?.warn?.('hnflow: cannot create the Zeus session: %o', error)
      throw coded('session-failed', 'the host rejected the new resident session', error)
    }
    const agent = handle?.agent
    if (agent === undefined || typeof agent.id !== 'string' || agent.id.length === 0) {
      throw coded('session-failed', 'the host returned no session id')
    }
    return agent
  }

  /**
   * Ensure a Zeus session; `forceNew` always creates one instead of reusing.
   * @param {{sessionId?: string, forceNew?: boolean}} [input] - optional requested session.
   * @returns {Promise<{sessionId: string, created: boolean, cwd: string}>} result.
   */
  const run = async (input = {}) => {
    const { root, zeus } = directories()
    prepareDirectories(root, zeus)
    const workspace = await ensureWorkspace(root)
    if (input?.forceNew === true) {
      const fresh = await createSession(root)
      await adopt(workspace, fresh.id, fresh.session)
      return { sessionId: fresh.id, created: true, cwd: root }
    }
    const requested = typeof input?.sessionId === 'string' ? input.sessionId.trim() : ''

    if (requested.length > 0) {
      const registry = typeof agents === 'function' ? agents() : agents
      let prior
      try {
        prior = registry?.get?.(requested)
      } catch (error) {
        logger?.warn?.('hnflow: cannot read the requested Zeus session: %o', error)
      }
      const priorCwd = prior?.session?.header?.cwd ?? prior?.session?.cwd
      if (prior !== undefined
        && prior.session?.header?.agentPreset === 'resident'
        && samePath(priorCwd, root)) {
        await adopt(workspace, requested, prior.session)
        return { sessionId: requested, created: false, cwd: root }
      }
      if (prior === undefined) {
        const persisted = await findSession(root)
        if (persisted !== undefined) {
          await adopt(workspace, persisted.id, undefined)
          return { sessionId: persisted.id, created: false, cwd: root }
        }
      }
    } else {
      const persisted = await findSession(root)
      if (persisted !== undefined) {
        const registry = typeof agents === 'function' ? agents() : agents
        const live = registry?.get?.(persisted.id)
        if (live?.session !== undefined) {
          await adopt(workspace, persisted.id, live.session)
        } else {
          await adopt(workspace, persisted.id, undefined)
        }
        return { sessionId: persisted.id, created: false, cwd: root }
      }
    }

    const agent = await createSession(root)
    await adopt(workspace, agent.id, agent.session)
    return { sessionId: agent.id, created: true, cwd: root }
  }

  let pending = null
  /**
   * Share one in-flight ensure across concurrent clicks unless `forceNew`.
   * @param {{sessionId?: string, forceNew?: boolean}} [input] - optional requested session.
   * @returns {Promise<{sessionId: string, created: boolean, cwd: string}>} result.
   */
  const ensure = (input = {}) => {
    if (input?.forceNew === true) return run(input)
    if (pending !== null) return pending
    pending = run(input).finally(() => { pending = null })
    return pending
  }

  return { ensure }
}

/**
 * Compare two paths using the host's case rules.
 * @param {unknown} left - first path.
 * @param {unknown} right - second path.
 * @returns {boolean} equal after resolution.
 */
function samePath(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || left.length === 0 || right.length === 0) return false
  const a = path.resolve(left)
  const b = path.resolve(right)
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b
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

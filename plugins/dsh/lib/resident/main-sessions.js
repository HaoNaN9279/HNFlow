/**
 * Main-agent conversation owner for Zeus.
 *
 * Zeus may create or reopen Athena/Metis/Hephaestus conversations, but it does
 * not drive them. This module owns the deterministic half: workspace matching,
 * ledger lookup, session creation and attachment. Choosing a candidate remains
 * the caller's job; `find` returns at most three.
 */

import { statSync } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

/** Agents that may own a main conversation. */
export const MAIN_AGENTS = Object.freeze(['athena', 'metis', 'hephaestus'])

const DEFAULT_PRESET = 'hnflow'
const ACTIVE_DAYS = 14

/**
 * Create the owner.
 * @param {{
 *   agents: () => Record<string, any> | undefined,
 *   agentPresets: () => Record<string, any> | undefined,
 *   agentDefaultModel: () => Record<string, any> | undefined,
 *   workspaceRegistry: () => Record<string, any> | undefined,
 *   sessionTitle: () => Record<string, any> | undefined,
 *   ledger: Record<string, any>,
 *   selectInitialAgent: (agent: unknown, name: string) => Promise<void>,
 *   now?: () => string,
 *   logger?: Record<string, any>,
 * }} options - dependencies.
 * @returns {Record<string, any>} owner.
 */
export function createMainAgentSessions(options) {
  const {
    agents,
    agentPresets,
    agentDefaultModel,
    workspaceRegistry,
    sessionTitle,
    ledger,
    selectInitialAgent,
    now = () => new Date().toISOString(),
    logger = {},
  } = options

  /**
   * Validate the requested main agent.
   * @param {unknown} value - agent name.
   * @returns {string} lower-case agent.
   */
  function requireAgent(value) {
    const agent = typeof value === 'string' ? value.toLowerCase() : ''
    if (!MAIN_AGENTS.includes(agent)) {
      throw coded('agent-invalid', `agent must be one of ${MAIN_AGENTS.join(', ')}`)
    }
    return agent
  }

  /**
   * Resolve an existing directory.
   * @param {unknown} value - path.
   * @returns {string} absolute path.
   */
  function requireDirectory(value) {
    if (typeof value !== 'string' || !path.isAbsolute(value)) {
      throw coded('cwd-invalid', 'cwd must be an absolute path')
    }
    try {
      if (!statSync(value).isDirectory()) throw coded('cwd-invalid', `cwd is not a directory: ${value}`)
    } catch (error) {
      if (typeof error?.code === 'string' && error.code.startsWith('cwd-')) throw error
      throw coded('cwd-invalid', `cwd does not exist: ${value}`)
    }
    return path.resolve(value)
  }

  /**
   * Find or create the registered workspace for a cwd.
   * @param {string} cwd - absolute directory.
   * @returns {Promise<Record<string, any>>} workspace.
   */
  async function ensureWorkspace(cwd) {
    const registry = workspaceRegistry()
    if (registry === undefined || typeof registry.resolveByPath !== 'function' || typeof registry.create !== 'function') {
      throw coded('workspace-unavailable', 'the host has no workspace registry')
    }
    let workspace
    try {
      workspace = await registry.resolveByPath(cwd)
    } catch (error) {
      throw coded('workspace-unavailable', error?.message ?? String(error))
    }
    if (workspace !== undefined) return workspace
    try {
      workspace = await registry.create(cwd)
    } catch (error) {
      throw coded('workspace-create-failed', error?.message ?? String(error))
    }
    if (workspace === undefined) throw coded('workspace-create-failed', `cannot register workspace ${cwd}`)
    return workspace
  }

  /**
   * Attach and pin a session to its workspace.
   * @param {Record<string, any>} workspace - workspace.
   * @param {string} sessionId - session id.
   * @returns {Promise<void>} resolves once attached.
   */
  async function adopt(workspace, sessionId) {
    const ids = Array.isArray(workspace?.sessionIds) ? workspace.sessionIds : []
    if (!ids.includes(sessionId)) {
      if (typeof workspace?.attachSession !== 'function') {
        throw coded('workspace-attach-failed', 'the workspace cannot attach sessions')
      }
      try {
        await workspace.attachSession(sessionId)
      } catch (error) {
        throw coded('workspace-attach-failed', error?.message ?? String(error))
      }
    }
    if (typeof workspace?.pinSession === 'function') {
      try {
        await workspace.pinSession(sessionId)
      } catch (error) {
        logger.warn?.('resident: cannot pin session %s: %s', sessionId, error?.message ?? String(error))
      }
    }
  }

  /**
   * Set a display title without failing the creation.
   * @param {Record<string, any>} session - host session.
   * @param {string} title - title.
   * @returns {void}
   */
  function rename(session, title) {
    if (typeof title !== 'string' || title.length === 0) return
    try {
      sessionTitle()?.rename?.(session, title)
    } catch (error) {
      logger.warn?.('resident: cannot rename session: %s', error?.message ?? String(error))
    }
  }

  /**
   * Read the default model selection.
   * @returns {Record<string, any>} selection.
   */
  function modelSelection() {
    const service = agentDefaultModel()
    if (service === undefined || typeof service.currentSelection !== 'function') {
      throw coded('model-unavailable', 'the host has no default model')
    }
    let selection
    try {
      selection = service.currentSelection()
    } catch (error) {
      throw coded('model-unavailable', error?.message ?? String(error))
    }
    if (typeof selection?.provider !== 'string' || typeof selection?.model !== 'string') {
      throw coded('model-unavailable', 'the default model has no provider/model')
    }
    return selection
  }

  async function dispose(handle) {
    try {
      await handle?.dispose?.()
    } catch (error) {
      logger.warn?.('resident: cannot dispose session: %s', error?.message ?? String(error))
    }
  }

  /**
   * Create a new main-agent session and register it.
   * @param {{agent: string, cwd: string, topic?: string, taskId?: string, designRef?: string}} input - request.
   * @returns {Promise<Record<string, any>>} created session.
   */
  async function create(input) {
    const agentName = requireAgent(input?.agent)
    const cwd = requireDirectory(input?.cwd)
    const registry = agents()
    if (registry === undefined || typeof registry.create !== 'function') {
      throw coded('agents-unavailable', 'the host has no agent registry')
    }
    const presets = agentPresets()
    if (presets === undefined || typeof presets.mount !== 'function') {
      throw coded('preset-unavailable', `preset ${DEFAULT_PRESET} is unavailable`)
    }
    const selection = modelSelection()
    const workspace = await ensureWorkspace(cwd)
    const sessionId = `session-${randomUUID()}`
    const agentOptions = {}
    for (const field of ['provider', 'model', 'reasoningEffort']) {
      if (selection[field] !== undefined) Object.defineProperty(agentOptions, field, { get: () => selection[field], enumerable: true })
    }
    let created
    try {
      created = await registry.create({
        sessionId,
        agentOptions,
        meta: { cwd, agentPreset: DEFAULT_PRESET },
        setup: async (agentCtx) => { await presets.mount(agentCtx, DEFAULT_PRESET) },
      })
    } catch (error) {
      if (error?.code === 'agent-preset/not-found') {
        throw coded('preset-unavailable', `preset ${DEFAULT_PRESET} is unavailable`)
      }
      throw coded('session-failed', error?.message ?? String(error))
    }
    const agent = created?.agent
    if (agent === undefined) {
      await dispose(created)
      throw coded('session-failed', 'the host did not return an agent')
    }
    const title = input?.topic ?? (input?.taskId !== undefined ? `${capitalize(agentName)} · ${input.taskId}` : `${capitalize(agentName)} · new`)
    try {
      await adopt(workspace, agent.id)
      await selectInitialAgent(agent, agentName)
      rename(agent.session, title)
    } catch (error) {
      await dispose(created)
      try { await workspace.detachSession?.(agent.id) } catch { /* best effort */ }
      throw error?.code !== undefined ? error : coded('session-failed', error?.message ?? String(error))
    }
    try {
      return await ledger.upsert({
        workspace: cwd,
        id: agent.id,
        agent: agentName,
        title,
        taskId: input?.taskId ?? null,
        designRef: input?.designRef ?? null,
        state: 'active',
        lastActive: now(),
      })
    } catch (error) {
      await dispose(created)
      try { await workspace.detachSession?.(agent.id) } catch { /* best effort */ }
      throw coded('session-failed', error?.message ?? String(error))
    }
  }

  /**
   * Reopen a live main session and refresh its ledger entry.
   * @param {string} sessionId - session id.
   * @returns {Promise<Record<string, any>>} session record.
   */
  async function open(sessionId) {
    const [record] = ledger.query({ state: 'active' }).filter((item) => item.id === sessionId)
    if (record === undefined || !MAIN_AGENTS.includes(record.agent)) {
      throw coded('session-missing', `no main-agent session ${sessionId}`)
    }
    const registry = agents()
    if (registry === undefined || typeof registry.get !== 'function') {
      throw coded('agents-unavailable', 'the host has no agent registry')
    }
    const agent = registry.get(sessionId)
    if (agent === undefined) throw coded('session-missing', `session ${sessionId} is not live`)
    const cwd = record.workspace
    const workspace = await ensureWorkspace(cwd)
    await adopt(workspace, sessionId)
    return ledger.upsert({ ...record, workspace: cwd, lastActive: now() })
  }

  /**
   * Return up to three reuse candidates.
   * @param {{agent: string, cwd: string, taskId?: string, designRef?: string}} input - query.
   * @returns {Array<Record<string, any>>} candidates.
   */
  function find(input) {
    const agentName = requireAgent(input?.agent)
    const cwd = typeof input?.cwd === 'string' ? input.cwd : ''
    if (cwd.length === 0) throw coded('cwd-invalid', 'cwd is required')
    const current = Date.parse(now())
    const floor = (Number.isFinite(current) ? current : Date.now()) - ACTIVE_DAYS * 24 * 60 * 60 * 1000
    return ledger.query({ workspace: cwd, agent: agentName, state: 'active' })
      .filter((item) => {
        if (input?.taskId !== undefined && item.taskId !== input.taskId) return false
        if (input?.designRef !== undefined && item.designRef !== input.designRef) return false
        const at = Date.parse(item.lastActive ?? '')
        return Number.isFinite(at) && at >= floor
      })
      .sort((a, b) => String(b.lastActive).localeCompare(String(a.lastActive)))
      .slice(0, 3)
  }

  return { create, open, find, list: (cwd) => ledger.query({ workspace: cwd, state: 'active' }).filter((item) => MAIN_AGENTS.includes(item.agent)).slice(0, 20), agents: MAIN_AGENTS }
}

function capitalize(value) {
  return value.length > 0 ? `${value[0].toUpperCase()}${value.slice(1)}` : value
}

function coded(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

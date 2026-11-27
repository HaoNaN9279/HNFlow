/**
 * Wake an idle resident session through the Agent registry.
 *
 * `followup` is the only inbox seam that starts a new turn on an idle Agent;
 * `inject` waits for a step that may never come. The message factory stays
 * injectable because the harness package that owns `createUserMessage` is not
 * resolvable from a plain Node test.
 */

/**
 * Create the wake seam.
 * @param {{
 *   agents?: (() => Record<string, any> | undefined) | Record<string, any> | undefined,
 *   isWakeTarget?: (agent: Record<string, any>) => boolean,
 *   loadUserMessage?: () => Promise<Function> | Function,
 *   logger?: Record<string, any>,
 * }} options - wiring.
 * @returns {(input: {task: Record<string, any>, text: string, sessionId?: string}) => Promise<{woke: boolean, reason: string | null}>} wake function.
 */
export function createResidentWake(options = {}) {
  const logger = options.logger ?? {}
  const resolveAgents = typeof options.agents === 'function' ? options.agents : () => options.agents

  return async (input) => {
    const sessionId = typeof input?.sessionId === 'string' ? input.sessionId.trim() : ''
    if (sessionId.length === 0) return { woke: false, reason: 'no-session' }
    let agents
    try {
      agents = resolveAgents()
    } catch (error) {
      logger.warn?.('resident: cannot read the agent registry: %o', error)
      return { woke: false, reason: 'no-agents' }
    }
    if (agents === undefined || agents === null || typeof agents.get !== 'function') {
      return { woke: false, reason: 'no-agents' }
    }
    let agent
    try {
      agent = agents.get(sessionId)
    } catch (error) {
      logger.warn?.('resident: cannot resolve the resident session %s: %o', sessionId, error)
      return { woke: false, reason: 'no-agent' }
    }
    if (agent === undefined || agent === null || typeof agent.followup !== 'function') {
      return { woke: false, reason: 'no-agent' }
    }
    if (typeof options.isWakeTarget === 'function') {
      let allowed = false
      try {
        allowed = options.isWakeTarget(agent) === true
      } catch (error) {
        logger.warn?.('resident: cannot verify the target preset for %s: %o', sessionId, error)
      }
      if (!allowed) return { woke: false, reason: 'not-resident' }
    }
    try {
      const load = options.loadUserMessage
      if (typeof load !== 'function') return { woke: false, reason: 'no-message-factory' }
      const create = await load()
      if (typeof create !== 'function') return { woke: false, reason: 'no-message-factory' }
      const task = input?.task ?? {}
      const message = create({
        content: [{ type: 'text', text: `[resident task ${String(task.id ?? '')}] ${input.text}` }],
        source: { kind: 'user' },
      })
      agent.followup(message)
      return { woke: true, reason: null }
    } catch (error) {
      logger.warn?.('resident: cannot wake the resident session %s: %o', sessionId, error)
      return { woke: false, reason: 'wake-failed' }
    }
  }
}

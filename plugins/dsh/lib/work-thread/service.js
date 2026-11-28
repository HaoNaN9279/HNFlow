/**
 * Work Thread service: the only place that decides whether a route is legal.
 *
 * A route changes the front Agent only on an explicit trigger and only after a
 * handoff from the Agent that is leaving. The store owns bytes; this layer owns
 * that rule and the display contract.
 */

import { foregroundAgentNames, isForegroundAgent } from './agents.js'
import { ROUTE_TRIGGERS, THREAD_PHASES } from './store.js'

/**
 * Coded failure.
 * @param {string} code - code.
 * @param {string} message - text.
 * @returns {Error} error.
 */
function failure(code, message) {
  return Object.assign(new Error(message), { code })
}

/**
 * Trim a required string.
 * @param {unknown} value - candidate.
 * @param {string} field - field name.
 * @returns {string} trimmed text.
 */
function required(value, field) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (text.length === 0) throw failure('field-required', `${field} is required`)
  return text
}

/**
 * Trim an optional string.
 * @param {unknown} value - candidate.
 * @param {number} max - cap.
 * @returns {string} text.
 */
function optional(value, max = 4000) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

/**
 * Create the Work Thread service.
 * @param {{store: Record<string, any>, logger?: Record<string, any>}} options - wiring.
 * @returns {Record<string, any>} service.
 */
export function createWorkThreadService(options) {
  const store = options.store
  const logger = options.logger ?? {}

  /**
   * Read a thread or fail.
   * @param {unknown} value - id.
   * @returns {Promise<Record<string, any>>} thread.
   */
  const read = async (value) => {
    const id = required(value, 'threadId')
    const thread = await store.get(id)
    if (thread === null) throw failure('thread-missing', `no work thread ${id}`)
    return thread
  }

  return {
    /**
     * Open the ledger.
     * @returns {Promise<void>} resolves.
     */
    async open() {
      await store.open()
    },
    /**
     * List threads.
     * @returns {Promise<Record<string, any>[]>} threads.
     */
    async listThreads() {
      return store.list()
    },
    /**
     * Read one thread.
     * @param {string} id - id.
     * @returns {Promise<Record<string, any>>} thread.
     */
    async getThread(id) {
      return read(id)
    },
    /**
     * List foreground agents and their contracts.
     * @returns {string[]} names.
     */
    listAgents() {
      return foregroundAgentNames()
    },
    /**
     * Create one thread.
     * @param {Record<string, any>} input - fields.
     * @returns {Promise<Record<string, any>>} thread.
     */
    async createThread(input) {
      const activeAgent = optional(input.activeAgent, 100) || 'Athena'
      if (!isForegroundAgent(activeAgent)) {
        throw failure('agent-background', `${activeAgent} is not declared foreground`)
      }
      if (input.mode === 'foreground' && !isForegroundAgent(activeAgent)) {
        throw failure('agent-background', `${activeAgent} cannot take the foreground`)
      }
      return store.create({ ...input, activeAgent })
    },
    /**
     * Patch thread metadata. Active agent/session only change through route.
     * @param {string} id - id.
     * @param {Record<string, any>} patch - fields.
     * @returns {Promise<Record<string, any>>} thread.
     */
    async updateThread(id, patch) {
      const thread = await read(id)
      if (patch.activeAgent !== undefined || patch.activeSessionId !== undefined) {
        throw failure('route-required', 'activeAgent/activeSessionId only change through route')
      }
      if (patch.mode === 'foreground' && !isForegroundAgent(thread.activeAgent)) {
        throw failure('agent-background', `${thread.activeAgent} cannot take the foreground`)
      }
      return store.update(thread.id, patch)
    },
    /**
     * Write the handoff for the current Agent.
     * @param {string} id - id.
     * @param {Record<string, any>} input - handoff body.
     * @returns {Promise<Record<string, any>>} thread.
     */
    async recordHandoff(id, input) {
      const thread = await read(id)
      const state = required(input.state, 'state')
      const next = required(input.next, 'next')
      const verify = required(input.verify, 'verify')
      const toAgent = optional(input.toAgent, 100)
      if (toAgent.length > 0 && !isForegroundAgent(toAgent)) {
        throw failure('agent-background', `${toAgent} is not declared foreground`)
      }
      const handoff = {
        fromAgent: thread.activeAgent,
        toAgent: toAgent || null,
        phase: thread.phase,
        goal: optional(input.goal, 1000) || thread.goal,
        state,
        decisions: optional(input.decisions, 4000),
        open: optional(input.open, 4000),
        artifacts: optional(input.artifacts, 4000),
        next,
        verify,
        frozen: optional(input.frozen, 2000),
        createdAt: new Date().toISOString(),
      }
      return store.routeState(thread.id, { handoff })
    },
    /**
     * Route the Thread to another foreground Agent.
     * @param {string} id - id.
     * @param {{toAgent?: string, sessionId?: string, trigger?: string, phase?: string, note?: string}} input - route.
     * @returns {Promise<Record<string, any>>} updated thread.
     */
    async route(id, input) {
      const thread = await read(id)
      const toAgent = required(input.toAgent, 'toAgent')
      const trigger = required(input.trigger, 'trigger')
      if (!ROUTE_TRIGGERS.includes(trigger)) {
        throw failure('trigger-invalid', `trigger must be one of ${ROUTE_TRIGGERS.join(', ')}`)
      }
      if (!isForegroundAgent(toAgent)) {
        throw failure('agent-background', `${toAgent} is not declared foreground`)
      }
      const sessionId = optional(input.sessionId, 200) || null
      const phase = optional(input.phase, 50) || thread.phase
      if (!THREAD_PHASES.includes(phase)) {
        throw failure('phase-invalid', `phase must be one of ${THREAD_PHASES.join(', ')}`)
      }
      if (toAgent === thread.activeAgent) {
        return store.routeState(thread.id, {
          activeSessionId: sessionId ?? thread.activeSessionId,
          phase,
        })
      }
      const handoff = thread.handoff
      if (handoff === null || handoff === undefined) {
        throw failure('handoff-required', `write a handoff before routing ${thread.activeAgent} -> ${toAgent}`)
      }
      if (handoff.phase !== thread.phase) {
        throw failure('handoff-stale', `handoff was written for phase ${String(handoff.phase)}, not ${thread.phase}`)
      }
      if (handoff.toAgent === null || handoff.toAgent === undefined) {
        throw failure('handoff-target-mismatch', 'handoff does not name a target agent')
      }
      if (handoff.toAgent !== toAgent) {
        throw failure('handoff-target-mismatch', `handoff targets ${String(handoff.toAgent)}, not ${toAgent}`)
      }
      logger?.info?.('hnflow: route %s %s -> %s (%s)', thread.id, thread.activeAgent, toAgent, trigger)
      return store.routeState(thread.id, {
        activeAgent: toAgent,
        activeSessionId: sessionId,
        phase,
        handoff: null,
        lastHandoff: handoff,
      })
    },
  }
}

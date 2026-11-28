/**
 * Agent interaction contracts for Work Thread routing.
 *
 * M30a only knows the built-in core agents. A custom agent is background-only
 * until its capability group can declare an interaction contract; claiming
 * foreground from a name alone would make the route unverifiable.
 */

/** Routing contract for one agent. */
export const FOREGROUND_AGENTS = Object.freeze({
  Athena: Object.freeze({
    interaction: 'foreground',
    input: Object.freeze(['design', 'task', 'report', 'code']),
    output: Object.freeze(['design', 'code', 'review', 'report']),
    handoff: true,
  }),
  Metis: Object.freeze({
    interaction: 'foreground',
    input: Object.freeze(['design', 'report']),
    output: Object.freeze(['design', 'report']),
    handoff: true,
  }),
  Hephaestus: Object.freeze({
    interaction: 'foreground',
    input: Object.freeze(['design', 'task', 'report', 'code']),
    output: Object.freeze(['code', 'review', 'report']),
    handoff: true,
  }),
})

/** The background-only contract used for unknown/custom agents. */
export const BACKGROUND_CONTRACT = Object.freeze({
  interaction: 'background',
  input: Object.freeze([]),
  output: Object.freeze(['report']),
  handoff: true,
})

/**
 * Read one agent contract.
 * @param {unknown} name - agent name.
 * @returns {Record<string, any>} contract; unknown agents are background.
 */
export function agentContract(name) {
  return typeof name === 'string' && FOREGROUND_AGENTS[name] !== undefined ? FOREGROUND_AGENTS[name] : BACKGROUND_CONTRACT
}

/**
 * Whether an agent may take the foreground of a Thread.
 * @param {unknown} name - agent name.
 * @returns {boolean} true for declared foreground agents.
 */
export function isForegroundAgent(name) {
  return agentContract(name).interaction === 'foreground'
}

/**
 * List the agents that may become active.
 * @returns {string[]} names.
 */
export function foregroundAgentNames() {
  return Object.keys(FOREGROUND_AGENTS)
}

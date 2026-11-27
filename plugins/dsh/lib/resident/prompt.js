/**
 * The resident agent's static prompt.
 *
 * The rules live beside the plugin (`resident/rules/resident.md`) so the P2
 * memory work and any later prompt split have one obvious home. Reading once at
 * module load keeps the system-prompt section synchronous and the cacheable
 * prefix stable.
 */

import { readFileSync } from 'node:fs'

/** Absolute path of the resident rules file. */
export const RESIDENT_RULES_FILE = new URL('../../resident/rules/resident.md', import.meta.url)

/** Absolute path of the memory rules file. */
export const RESIDENT_MEMORY_RULES_FILE = new URL('../../resident/rules/memory.md', import.meta.url)

/** Resident persona and rules, trimmed. */
export const RESIDENT_PROMPT = [
  readFileSync(RESIDENT_RULES_FILE, 'utf8').trim(),
  readFileSync(RESIDENT_MEMORY_RULES_FILE, 'utf8').trim(),
].join('\n\n')

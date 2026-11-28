/**
 * The resident agent's static prompt.
 *
 * The identity lives in `resident/SOUL.md`; the rules sit beside the plugin
 * (`resident/rules/`). Reading once at module load keeps the system-prompt
 * section synchronous and the cacheable prefix stable. The order is fixed:
 * SOUL, then resident rules, then memory rules.
 */

import { readFileSync } from 'node:fs'

/** Absolute path of the resident identity file. */
export const RESIDENT_SOUL_FILE = new URL('../../resident/SOUL.md', import.meta.url)

/** Absolute path of the resident rules file. */
export const RESIDENT_RULES_FILE = new URL('../../resident/rules/resident.md', import.meta.url)

/** Absolute path of the memory rules file. */
export const RESIDENT_MEMORY_RULES_FILE = new URL('../../resident/rules/memory.md', import.meta.url)

/** Zeus identity and resident rules, trimmed. */
export const RESIDENT_PROMPT = [
  readFileSync(RESIDENT_SOUL_FILE, 'utf8').trim(),
  readFileSync(RESIDENT_RULES_FILE, 'utf8').trim(),
  readFileSync(RESIDENT_MEMORY_RULES_FILE, 'utf8').trim(),
].join('\n\n')

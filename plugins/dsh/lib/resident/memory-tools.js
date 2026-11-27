/**
 * The two resident memory tools.
 *
 * Search returns pointers, never whole files. Read returns one bounded section,
 * never the library. The split is the context budget: the model spends tokens
 * only on the file it decided to open.
 */

import { defineTool } from '../tool-schema.js'

/**
 * Build `memory_search` and `memory_read`.
 * @param {{memory: Record<string, any>}} options - wiring.
 * @returns {Record<string, any>[]} tool definitions.
 */
export function createResidentMemoryTools(options) {
  const { memory } = options

  const search = defineTool({
    name: 'memory_search',
    description:
      'Search resident memory by keyword. Returns at most 8 pointers (path:line, scope, summary); it never returns a whole file. The index is tried first; a miss greps every memory file. Use this before asking the user something they may have already told you. Then call memory_read on one hit.',
    parameters: {
      query: { type: 'string', required: true, description: 'Keywords or a short phrase.' },
      limit: { type: 'integer', description: 'Max pointers, 1–8; defaults to 8.' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    execute: async (args) => {
      try {
        const result = await memory.search(args.query, { limit: args.limit })
        if (result.hits.length === 0) return `No memory hit for "${String(args.query).trim()}".`
        const lines = [`Found ${result.hits.length} via ${result.mode === 'index' ? 'index' : 'grep'}:`]
        for (const hit of result.hits) {
          lines.push(`- ${hit.path}:${hit.line} [${hit.scope}] ${hit.summary ?? ''}`.trimEnd())
        }
        return lines.join('\n')
      } catch (error) {
        return `error ${error?.code ?? 'internal'}: ${error?.message ?? String(error)}`
      }
    },
  })

  const read = defineTool({
    name: 'memory_read',
    description:
      'Read one bounded section of a resident memory file. Pass the path from memory_search and optionally its line to center the section. At most 2 KB is returned. The memory index and paths outside the memory root are refused.',
    parameters: {
      path: { type: 'string', required: true, description: 'Relative memory path from memory_search.' },
      line: { type: 'integer', description: 'One-based line to center the section on.' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    execute: async (args) => {
      try {
        const result = await memory.read(args.path, { line: args.line })
        const head = `${result.path}:${result.line}${result.truncated ? ' (truncated)' : ''}`
        return `${head}\n${result.content}`
      } catch (error) {
        return `error ${error?.code ?? 'internal'}: ${error?.message ?? String(error)}`
      }
    },
  })

  return [search, read]
}

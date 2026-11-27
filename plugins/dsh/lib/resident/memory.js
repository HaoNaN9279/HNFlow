/**
 * Resident memory: a small md tree, an index-first search and a bounded read.
 *
 * The index is not a database. It is a generated table of contents whose only
 * job is to narrow a query to a handful of files before the model reads a
 * section. A miss falls back to a full grep, so a stale index degrades recall
 * instead of hiding files.
 */

import { mkdir, readdir, readFile, realpath, rename, stat, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { TextDecoder } from 'node:util'

import { RESIDENT_DEFAULTS } from './config.js'

/** Generated table of contents; never a memory file itself. */
export const MEMORY_INDEX_FILE = 'index.md'

/** Fixed roots; the design forbids ad-hoc per-task files. */
const MEMORY_DIRS = Object.freeze(['projects', 'episodes', 'procedures'])

/** Fatal decoder: a cut in the middle of a code point must not become U+FFFD. */
const UTF8 = new TextDecoder('utf-8', { fatal: true })

/**
 * Cut text to a byte cap without splitting a UTF-8 code point.
 * @param {string} text - source.
 * @param {number} max - byte cap.
 * @returns {string} text whose UTF-8 length is at most max.
 */
function truncateUtf8(text, max) {
  const bytes = Buffer.from(text)
  if (bytes.length <= max) return text
  let end = max
  while (end > 0) {
    try {
      return UTF8.decode(bytes.subarray(0, end))
    } catch {
      end -= 1
    }
  }
  return ''
}

/** Seed files created on first open. */
const SEEDS = Object.freeze({
  'user.md': '---\nid: user\nscope: user\ntags: [preference, style]\nsummary: 用户偏好\n---\n\n# 用户偏好\n',
  'machine.md': '---\nid: machine\nscope: machine\ntags: [machine, tool, path]\nsummary: 本机偏好\n---\n\n# 本机偏好\n',
})

/**
 * Create the memory surface.
 * @param {{root: string, now?: () => string, logger?: Record<string, any>}} options - wiring.
 * @returns {Record<string, any>} memory API.
 */
export function createResidentMemory(options) {
  let root = path.resolve(options.root)
  const now = options.now ?? (() => new Date().toISOString())
  const logger = options.logger ?? {}
  const maxReadBytes = RESIDENT_DEFAULTS.memoryReadBytes
  const maxSummaryBytes = RESIDENT_DEFAULTS.memorySummaryBytes

  /**
   * Create the tree and seed files if absent.
   * @returns {Promise<void>} resolves when ready.
   */
  const open = async () => {
    await mkdir(root, { recursive: true })
    for (const dir of MEMORY_DIRS) await mkdir(path.join(root, dir), { recursive: true })
    for (const [name, text] of Object.entries(SEEDS)) {
      const file = path.join(root, name)
      try {
        await stat(file)
      } catch {
        await writeFile(file, text, 'utf8')
      }
    }
    await rebuildIndex()
  }

  /**
   * Every markdown file except the generated index, in stable order.
   * @returns {Promise<string[]>} relative paths.
   */
  const listFiles = async () => {
    /** @type {string[]} */
    const files = []
    /**
     * Walk one directory.
     * @param {string} dir - absolute directory.
     * @param {string} prefix - relative prefix.
     * @returns {Promise<void>} resolves after the walk.
     */
    const walk = async (dir, prefix) => {
      let entries
      try {
        entries = await readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue
        const relative = prefix.length > 0 ? `${prefix}/${entry.name}` : entry.name
        if (entry.isDirectory()) {
          await walk(path.join(dir, entry.name), relative)
        } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md') && relative.toLowerCase() !== MEMORY_INDEX_FILE) {
          files.push(relative)
        }
      }
    }
    await walk(root, '')
    return files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  }

  /**
   * Parse the tiny front-matter subset the memory files use.
   * @param {string} text - markdown.
   * @returns {{fields: Record<string, string>, body: string}} parsed parts.
   */
  const parse = (text) => {
    const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/u.exec(text)
    if (match === null) return { fields: {}, body: text }
    /** @type {Record<string, string>} */
    const fields = {}
    for (const line of match[1].split(/\r?\n/u)) {
      const at = line.indexOf(':')
      if (at < 0) continue
      fields[line.slice(0, at).trim()] = line.slice(at + 1).trim()
    }
    return { fields, body: text.slice(match[0].length) }
  }

  /**
   * First non-heading line, used as a pointer summary.
   * @param {string} body - markdown after front matter.
   * @returns {string} short summary.
   */
  const firstLine = (body) => {
    for (const line of body.split(/\r?\n/u)) {
      const text = line.replace(/^#+\s*/u, '').trim()
      if (text.length > 0) return text.slice(0, 160)
    }
    return ''
  }

  /**
   * Build one index entry from a file.
   * @param {string} file - relative path.
   * @returns {Promise<{path: string, scope: string, keywords: string, summary: string}>} entry.
   */
  const entryOf = async (file) => {
    const text = await readFile(path.join(root, file), 'utf8')
    const { fields, body } = parse(text)
    const tags = String(fields.tags ?? '').replace(/^\[|\]$/gu, '').split(',').map((tag) => tag.trim()).filter(Boolean)
    const words = new Set(tags)
    for (const part of file.replace(/\.md$/u, '').split('/')) {
      for (const word of part.split(/[^A-Za-z0-9\u4e00-\u9fa5]+/u)) {
        if (word.length > 0) words.add(word)
      }
    }
    return {
      path: file,
      scope: fields.scope ?? (file.includes('/') ? file.split('/')[0] : 'root'),
      keywords: [...words].sort().join(' '),
      summary: fields.summary ?? firstLine(body),
    }
  }

  /**
   * Render the index body.
   * @param {{path: string, scope: string, keywords: string}[]} entries - entries.
   * @returns {string} markdown.
   */
  const render = (entries) => {
    const lines = ['# Memory index', '', 'Generated by memory_search; do not edit.', '']
    for (const entry of entries) lines.push(`- ${entry.path} | ${entry.scope} | ${entry.keywords}`)
    return `${lines.join('\n')}\n`
  }

  /**
   * Rebuild the index from the current file set, preserving the file when the
   * rendered content is identical.
   * @returns {Promise<void>} resolves when written or unchanged.
   */
  const rebuildIndex = async () => {
    const files = await listFiles()
    /** @type {{path: string, scope: string, keywords: string, summary: string}[]} */
    const entries = []
    for (const file of files) {
      try {
        entries.push(await entryOf(file))
      } catch (error) {
        logger.warn?.('resident: cannot index %s: %o', file, error)
      }
    }
    const next = render(entries)
    const file = path.join(root, MEMORY_INDEX_FILE)
    let current = null
    try {
      current = await readFile(file, 'utf8')
    } catch {
      current = null
    }
    if (current === next) return
    const temporary = path.join(root, `.${MEMORY_INDEX_FILE}.${randomUUID().slice(0, 8)}.tmp`)
    await writeFile(temporary, next, 'utf8')
    await rename(temporary, file)
  }

  /**
   * Parse index lines into entries.
   * @param {string} text - index markdown.
   * @returns {{path: string, scope: string, keywords: string}[]} entries.
   */
  const readIndex = (text) => {
    /** @type {{path: string, scope: string, keywords: string}[]} */
    const entries = []
    for (const line of text.split(/\r?\n/u)) {
      if (!line.startsWith('- ')) continue
      const parts = line.slice(2).split(' | ').map((part) => part.trim())
      if (parts.length < 2 || parts[0].length === 0) continue
      entries.push({ path: parts[0], scope: parts[1], keywords: parts[2] ?? '' })
    }
    return entries
  }

  /**
   * Ensure the index exists and matches the current file set.
   * @returns {Promise<void>} resolves when usable.
   */
  const ensureIndex = async () => {
    const files = await listFiles()
    const file = path.join(root, MEMORY_INDEX_FILE)
    let text = null
    try {
      text = await readFile(file, 'utf8')
    } catch {
      text = null
    }
    if (text === null) {
      await rebuildIndex()
      return
    }
    const indexed = readIndex(text).map((entry) => entry.path)
    if (indexed.length !== files.length || indexed.some((entry, index) => entry !== files[index])) await rebuildIndex()
  }

  /**
   * Locate the first line containing any token.
   * @param {string} text - file content.
   * @param {string[]} tokens - lower-case tokens.
   * @returns {{line: number, excerpt: string}} location.
   */
  const locate = (text, tokens) => {
    const lines = text.split(/\r?\n/u)
    for (let index = 0; index < lines.length; index += 1) {
      const lower = lines[index].toLowerCase()
      if (tokens.some((token) => lower.includes(token))) {
        return { line: index + 1, excerpt: lines[index].trim().slice(0, 160) }
      }
    }
    return { line: 1, excerpt: firstLine(text) }
  }

  /**
   * Search index entries first.
   * @param {string} query - free text.
   * @param {{limit?: number}} [options] - limit (max 8).
   * @returns {Promise<{mode: 'index' | 'grep' | 'none', hits: Record<string, any>[]}>} result.
   */
  const search = async (query, options = {}) => {
    const text = typeof query === 'string' ? query.trim() : ''
    if (text.length === 0) throw Object.assign(new Error('query is required'), { code: 'field-required' })
    const limit = Math.min(Math.max(Number(options.limit) || 8, 1), 8)
    await ensureIndex()
    const tokens = text.toLowerCase().split(/\s+/u).filter(Boolean)
    /** @type {{path: string, scope: string, keywords: string}[]} */
    let entries = []
    try {
      entries = readIndex(await readFile(path.join(root, MEMORY_INDEX_FILE), 'utf8'))
    } catch {
      entries = []
    }
    const scored = entries.map((entry) => {
      const keywords = entry.keywords.toLowerCase()
      let score = 0
      if (keywords.includes(text.toLowerCase())) score += 4
      for (const token of tokens) {
        if (keywords.split(/\s+/u).includes(token)) score += 2
        else if (keywords.includes(token)) score += 1
        if (entry.path.toLowerCase().includes(token)) score += 1
      }
      return { entry, score }
    }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score || a.entry.path.localeCompare(b.entry.path))
    if (scored.length > 0) {
      const hits = []
      for (const item of scored.slice(0, limit)) {
        let content
        try {
          content = await readFile(path.join(root, item.entry.path), 'utf8')
        } catch {
          continue
        }
        const lower = content.toLowerCase()
        if (!tokens.some((token) => lower.includes(token))) continue
        const { fields, body } = parse(content)
        const at = locate(content, tokens)
        hits.push({
          path: item.entry.path,
          scope: item.entry.scope,
          summary: fields.summary ?? firstLine(body),
          ...at,
        })
      }
      if (hits.length > 0) return { mode: 'index', hits }
    }
    const hits = await grep(tokens, text, limit)
    return { mode: hits.length > 0 ? 'grep' : 'none', hits }
  }

  /**
   * Full-text fallback over every memory file.
   * @param {string[]} tokens - lower-case tokens.
   * @param {string} phrase - original query.
   * @param {number} limit - max hits.
   * @returns {Promise<Record<string, any>[]>} hits.
   */
  const grep = async (tokens, phrase, limit) => {
    const files = await listFiles()
    /** @type {Record<string, any>[]} */
    const hits = []
    for (const file of files) {
      let content
      try {
        content = await readFile(path.join(root, file), 'utf8')
      } catch {
        continue
      }
      const lower = content.toLowerCase()
      const at = lower.includes(phrase.toLowerCase()) ? locate(content, [phrase.toLowerCase()]) : locate(content, tokens)
      if (!tokens.some((token) => lower.includes(token))) continue
      hits.push({ path: file, scope: file.includes('/') ? file.split('/')[0] : 'root', summary: at.excerpt, ...at })
      if (hits.length >= limit) break
    }
    return hits
  }

  /**
   * Validate and resolve a memory path.
   * @param {string} file - relative path.
   * @returns {string} absolute path.
   */
  const resolveFile = (file) => {
    if (typeof file !== 'string' || file.trim().length === 0) throw Object.assign(new Error('path is required'), { code: 'field-required' })
    const relative = file.trim().replaceAll('\\', '/').replace(/^\.\//u, '')
    if (path.isAbsolute(relative) || /^[A-Za-z]:/u.test(relative) || relative.includes('\0')) {
      throw Object.assign(new Error(`not a memory path: ${file}`), { code: 'path-invalid' })
    }
    const normalized = path.posix.normalize(relative)
    if (normalized === '..' || normalized.startsWith('../') || normalized.split('/').includes('..')) {
      throw Object.assign(new Error(`not a memory path: ${file}`), { code: 'path-invalid' })
    }
    if (!normalized.toLowerCase().endsWith('.md')) throw Object.assign(new Error('path must end with .md'), { code: 'path-invalid' })
    if (normalized.toLowerCase() === MEMORY_INDEX_FILE) {
      throw Object.assign(new Error('the memory index is tool-side only'), { code: 'path-invalid' })
    }
    const absolute = path.resolve(root, normalized)
    if (absolute !== root && !absolute.startsWith(`${root}${path.sep}`)) {
      throw Object.assign(new Error(`not a memory path: ${file}`), { code: 'path-invalid' })
    }
    return absolute
  }

  /**
   * Read a bounded section around a line.
   * @param {string} file - relative path.
   * @param {{line?: number}} [options] - one-based center line.
   * @returns {Promise<{path: string, line: number, content: string, truncated: boolean}>} section.
   */
  const read = async (file, options = {}) => {
    const absolute = resolveFile(file)
    const base = await realpath(root)
    const real = await realpath(absolute)
    const compare = process.platform === 'win32' ? (value) => value.toLowerCase() : (value) => value
    const rootKey = compare(base)
    const realKey = compare(real)
    if (realKey !== rootKey && !realKey.startsWith(`${rootKey}${path.sep}`)) {
      throw Object.assign(new Error(`not a memory path: ${file}`), { code: 'path-invalid' })
    }
    const text = await readFile(real, 'utf8')
    const lines = text.split(/\r?\n/u)
    const requested = Number.isInteger(options.line) && options.line > 0 ? options.line : 1
    const center = lines.length === 0 ? 1 : Math.min(requested, lines.length)
    const start = Math.max(0, center - 11)
    const end = Math.min(lines.length, center + 10)
    let content = lines.slice(start, end).join('\n')
    let truncated = start > 0 || end < lines.length
    if (Buffer.byteLength(content) > maxReadBytes) {
      content = truncateUtf8(content, maxReadBytes)
      truncated = true
    }
    return { path: path.relative(root, absolute).replaceAll('\\', '/'), line: start + 1, content, truncated }
  }

  /**
   * The segment-start user summary.
   * @returns {Promise<string>} at most 1.5 KB, empty when unreadable.
   */
  const summary = async () => {
    try {
      const text = await readFile(path.join(root, 'user.md'), 'utf8')
      const body = parse(text).body.trim()
      return truncateUtf8(body, maxSummaryBytes)
    } catch {
      return ''
    }
  }

  /**
   * The same summary for a synchronous prompt section.
   * @returns {string} at most 1.5 KB, or '' before the first open.
   */
  const summarySync = () => {
    try {
      const body = parse(readFileSync(path.join(root, 'user.md'), 'utf8')).body.trim()
      return truncateUtf8(body, maxSummaryBytes)
    } catch {
      return ''
    }
  }

  /**
   * Move the memory tree and re-seed it. Existing files stay where they are;
   * the settings page never migrates a tree behind the human's back.
   * @param {string} next - absolute directory.
   * @returns {Promise<void>} resolves once the new tree is ready.
   */
  const setRoot = async (next) => {
    root = path.resolve(next)
    await open()
  }

  return {
    rootPath: () => root,
    setRoot,
    open,
    listFiles,
    rebuildIndex,
    search,
    read,
    summary,
    summarySync,
  }
}

/**
 * Parse the generated index, exposed for tests and callers that cache it.
 * @param {string} text - index markdown.
 * @returns {{path: string, scope: string, keywords: string}[]} entries.
 */
export function parseMemoryIndex(text) {
  const entries = []
  for (const line of String(text).split(/\r?\n/u)) {
    if (!line.startsWith('- ')) continue
    const parts = line.slice(2).split(' | ').map((part) => part.trim())
    if (parts.length >= 2 && parts[0].length > 0) entries.push({ path: parts[0], scope: parts[1], keywords: parts[2] ?? '' })
  }
  return entries
}

/**
 * Parse the front-matter subset.
 * @param {string} text - markdown.
 * @returns {{fields: Record<string, string>, body: string}} parsed parts.
 */
export function parseMemoryFrontMatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/u.exec(String(text))
  if (match === null) return { fields: {}, body: String(text) }
  const fields = {}
  for (const line of match[1].split(/\r?\n/u)) {
    const at = line.indexOf(':')
    if (at >= 0) fields[line.slice(0, at).trim()] = line.slice(at + 1).trim()
  }
  return { fields, body: String(text).slice(match[0].length) }
}

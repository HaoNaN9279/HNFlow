import path from 'node:path'
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'

/** Directory under the resident root that holds one file per archived segment. */
export const EPOCHS_DIR = 'epochs'
const EPOCH_FILE = /^(\d+)\.md$/u
const DEFAULT_PAGE = 20
const MAX_PAGE = 100
const SUMMARY_CHARS = 160

/** @param {unknown} value */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** @param {unknown} content */
function textOf(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (!isRecord(block) || block.type !== 'text' || typeof block.text !== 'string') continue
    parts.push(block.text)
  }
  return parts.join('\n')
}

/** @param {unknown} event */
function eventText(event) {
  if (!isRecord(event) || typeof event.type !== 'string') return null
  const data = event.data
  if (event.type === 'user/message') {
    const text = textOf(isRecord(data) ? data.content : undefined).trim()
    return text.length === 0 ? null : { role: 'user', text }
  }
  if (event.type === 'assistant/message') {
    const message = isRecord(data) ? data.message : undefined
    const text = textOf(isRecord(message) ? message.content : undefined).trim()
    return text.length === 0 ? null : { role: 'assistant', text }
  }
  return null
}

/** @param {string} text */
function oneLine(text) {
  return text.replaceAll(/\s+/gu, ' ').trim()
}

/** @param {string} text */
function escapeText(text) {
  return text.replaceAll('\\', '\\\\').replaceAll('\n', '\\n').replaceAll('\r', '')
}

/** @param {string} text */
function unescapeText(text) {
  return text.replaceAll(/\\n|\\\\/gu, (match) => (match === '\\n' ? '\n' : '\\'))
}

/** @param {{id:number,sessionId:string,createdAt:string,messages:number,summary:string}} meta */
function renderEpoch(meta, messages) {
  const front = [
    '---',
    `id: ${meta.id}`,
    `sessionId: ${meta.sessionId}`,
    `createdAt: ${meta.createdAt}`,
    `messages: ${meta.messages}`,
    `summary: ${meta.summary}`,
    '---',
    '',
  ]
  const body = messages.map((message) => `- ${message.role}: ${escapeText(message.text)}`)
  return `${front.join('\n')}${body.join('\n')}\n`
}

/** @param {string} source */
function parseEpoch(source) {
  if (!source.startsWith('---\n')) throw coded('epoch-invalid', 'the epoch file is malformed')
  const end = source.indexOf('\n---\n', 4)
  if (end === -1) throw coded('epoch-invalid', 'the epoch file is malformed')
  const head = source.slice(4, end).split('\n')
  /** @type {Record<string,string>} */
  const fields = {}
  for (const line of head) {
    const at = line.indexOf(': ')
    if (at === -1) continue
    fields[line.slice(0, at)] = line.slice(at + 2)
  }
  const id = Number(fields.id)
  const messages = Number(fields.messages)
  if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(messages) || messages < 0) {
    throw coded('epoch-invalid', 'the epoch file is malformed')
  }
  const body = source.slice(end + 5)
  /** @type {{role:string,text:string}[]} */
  const parsed = []
  for (const line of body.split('\n')) {
    if (!line.startsWith('- ')) continue
    const value = line.slice(2)
    const at = value.indexOf(': ')
    if (at === -1) continue
    const role = value.slice(0, at)
    if (role !== 'user' && role !== 'assistant') continue
    parsed.push({ role, text: unescapeText(value.slice(at + 2)) })
  }
  return {
    id,
    sessionId: fields.sessionId ?? '',
    createdAt: fields.createdAt ?? '',
    messages: parsed.length,
    summary: fields.summary ?? '',
    items: parsed,
  }
}

/**
 * Archive and read resident segments as markdown files.
 * @param {{root:string, sessions?:()=>any, now?:()=>number, logger?:{warn:Function}}} options
 */
export function createResidentEpochs(options) {
  const sessions = options.sessions
  const now = options.now ?? (() => Date.now())
  const root = path.resolve(options.root)
  const dir = path.join(root, EPOCHS_DIR)

  const open = async () => {
    await mkdir(dir, { recursive: true })
  }

  /** @param {number} limit */
  const list = async (limit = 50) => {
    await open()
    const bound = Number.isSafeInteger(limit) ? Math.min(Math.max(limit, 1), MAX_PAGE) : 50
    const names = (await readdir(dir)).filter((name) => EPOCH_FILE.test(name))
    names.sort((left, right) => Number.parseInt(right, 10) - Number.parseInt(left, 10))
    const selected = names.slice(0, bound)
    const epochs = []
    for (const name of selected) {
      try {
        const parsed = parseEpoch(await readFile(path.join(dir, name), 'utf8'))
        epochs.push({
          id: parsed.id,
          sessionId: parsed.sessionId,
          createdAt: parsed.createdAt,
          messages: parsed.messages,
          summary: parsed.summary,
        })
      } catch (error) {
        options.logger?.warn?.('resident: cannot read epoch %s: %o', name, error)
      }
    }
    return epochs
  }

  /** @param {number} id @param {{offset?:number,limit?:number}} [page] */
  const read = async (id, page = {}) => {
    if (!Number.isSafeInteger(id) || id <= 0) throw coded('epoch-invalid', 'the epoch file is malformed')
    const offset = Number.isSafeInteger(page.offset) ? Math.max(page.offset, 0) : 0
    const limit = Number.isSafeInteger(page.limit) ? Math.min(Math.max(page.limit, 1), MAX_PAGE) : DEFAULT_PAGE
    const file = path.join(dir, `${id}.md`)
    let source
    try {
      source = await readFile(file, 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') throw coded('epoch-missing', 'the epoch does not exist')
      throw error
    }
    const parsed = parseEpoch(source)
    const items = parsed.items.slice(offset, offset + limit)
    return {
      id: parsed.id,
      sessionId: parsed.sessionId,
      createdAt: parsed.createdAt,
      messages: parsed.messages,
      summary: parsed.summary,
      offset,
      limit,
      items,
      nextOffset: offset + items.length < parsed.messages ? offset + items.length : null,
    }
  }

  let archiving = Promise.resolve()
  /** @param {string} sessionId */
  const archive = async (sessionId) => {
    if (typeof sessions !== 'function') throw coded('sessions-unavailable', 'the session store is not wired')
    let session
    try {
      const store = sessions()
      if (store === undefined || store === null) throw coded('sessions-unavailable', 'the session store is not available')
      session = store.get?.(sessionId)
    } catch (error) {
      if (error?.code === 'sessions-unavailable') throw error
      throw coded('sessions-unavailable', 'the session store is not available')
    }
    if (session === undefined || session === null) throw coded('session-not-found', 'the session does not exist')
    if (typeof session.snapshotEvents !== 'function') throw coded('session-unreadable', 'the session log cannot be read')
    let events
    try {
      events = session.snapshotEvents()
    } catch {
      throw coded('session-unreadable', 'the session log cannot be read')
    }
    const messages = []
    for (const event of events) {
      const text = eventText(event)
      if (text !== null) messages.push(text)
    }
    if (messages.length === 0) throw coded('session-empty', 'the session has no user or assistant text')
    const write = archiving.then(async () => {
      await open()
      const names = (await readdir(dir)).filter((name) => EPOCH_FILE.test(name))
      const next = names.reduce((highest, name) => Math.max(highest, Number.parseInt(name, 10)), 0) + 1
      const first = messages.find((message) => message.role === 'user')?.text ?? messages[0].text
      const meta = {
        id: next,
        sessionId: session.id ?? sessionId,
        createdAt: new Date(now()).toISOString(),
        messages: messages.length,
        summary: oneLine(first).slice(0, SUMMARY_CHARS),
      }
      const target = path.join(dir, `${next}.md`)
      const temporary = `${target}.tmp-${randomUUID().slice(0, 8)}`
      await writeFile(temporary, renderEpoch(meta, messages), 'utf8')
      await rename(temporary, target)
      return { ...meta, items: messages, offset: 0, limit: DEFAULT_PAGE, nextOffset: null }
    })
    archiving = write.catch(() => {})
    return write
  }

  return { root, dir, open, list, read, archive }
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

import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  canonicalWorkspace,
  createResidentSessionLedger,
  parseSessionLedger,
} from '../lib/resident/session-ledger.js'

async function workspace(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'dsh-sessions-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  return root
}

function session(id, cwd, extra = {}) {
  return {
    id,
    header: { id, cwd, agentPreset: 'hnflow' },
    projectionValues: { agent: 'hephaestus' },
    title: `title ${id}`,
    ...extra,
  }
}

test('canonical workspaces use lowercase drive paths and forward slashes', () => {
  assert.equal(canonicalWorkspace('D:/workspace/HNFlow'), 'd:/workspace/hnflow')
  assert.equal(canonicalWorkspace(''), '')
})

test('registers live sessions by workspace', async (t) => {
  const root = await workspace(t)
  const ledger = createResidentSessionLedger({
    root,
    sessions: () => ({
      list: () => [
        session('a', 'd:/workspace/one'),
        session('b', 'd:/workspace/two'),
        session('c', 'd:/workspace/one'),
      ],
    }),
    sessionTitle: () => ({ get: (item) => ({ title: `T · ${item.id}` }) }),
    now: () => '2026-12-02T00:00:00.000Z',
    debounceMs: 1,
  })

  await ledger.open()
  await ledger.register()
  await ledger.flush()

  const data = ledger.list()
  assert.deepEqual(data.workspaces['d:/workspace/one'].sessions.map((item) => item.id), ['a', 'c'])
  assert.equal(data.workspaces['d:/workspace/one'].sessions[0].agent, 'hephaestus')
  assert.equal(data.workspaces['d:/workspace/one'].sessions[0].title, 'T · a')
})

test('records message summaries and turn activity', async (t) => {
  const root = await workspace(t)
  const ledger = createResidentSessionLedger({
    root,
    sessionTitle: () => ({ get: () => 'Athena · work' }),
    now: () => '2026-12-02T00:00:00.000Z',
    debounceMs: 1,
  })
  await ledger.open()

  assert.equal(ledger.recordEvent(session('a', 'd:/workspace/one'), {
    type: 'user/message',
    data: { content: [{ type: 'text', text: 'hello' }] },
    time: Date.parse('2026-12-02T01:00:00.000Z'),
  }), true)
  ledger.recordEvent(session('a', 'd:/workspace/one'), {
    type: 'assistant/message',
    data: { message: { content: [{ type: 'text', text: 'done' }] } },
    time: Date.parse('2026-12-02T01:01:00.000Z'),
  })
  ledger.recordEvent(session('a', 'd:/workspace/one'), {
    type: 'turn/end',
    data: {},
    time: Date.parse('2026-12-02T01:02:00.000Z'),
  })
  await ledger.flush()

  const item = ledger.list().workspaces['d:/workspace/one'].sessions[0]
  assert.equal(item.lastSummary, 'done')
  assert.equal(item.lastActive, '2026-12-02T01:02:00.000Z')

  const saved = JSON.parse(await readFile(ledger.file, 'utf8'))
  assert.equal(saved.workspaces['d:/workspace/one'].sessions[0].lastSummary, 'done')
})

test('keeps at most one entry per session and 500 characters', async (t) => {
  const root = await workspace(t)
  const ledger = createResidentSessionLedger({ root, debounceMs: 1 })
  await ledger.open()
  const long = 'x'.repeat(700)

  ledger.recordEvent(session('a', 'd:/workspace/one'), {
    type: 'assistant/message',
    data: { message: { content: 'short' } },
  })
  ledger.recordEvent(session('a', 'd:/workspace/one'), {
    type: 'assistant/message',
    data: { message: { content: 'short again' } },
  })
  ledger.recordEvent(session('b', 'd:/workspace/one'), {
    type: 'assistant/message',
    data: { message: { content: long } },
  })
  await ledger.flush()

  const items = ledger.list().workspaces['d:/workspace/one'].sessions
  assert.equal(items.length, 2)
  assert.equal(items[0].lastSummary, 'short again')
  assert.equal(items[1].lastSummary.length, 500)
})

test('debounces event writes without losing the latest summary', async (t) => {
  const root = await workspace(t)
  const ledger = createResidentSessionLedger({ root, debounceMs: 100 })
  await ledger.open()
  ledger.recordEvent(session('a', 'd:/workspace/one'), {
    type: 'user/message',
    data: { content: 'first' },
  })

  await new Promise((resolve) => setTimeout(resolve, 20))
  await assert.rejects(readFile(ledger.file, 'utf8'), /ENOENT/)

  ledger.recordEvent(session('a', 'd:/workspace/one'), {
    type: 'assistant/message',
    data: { message: { content: 'latest' } },
  })

  await new Promise((resolve) => setTimeout(resolve, 150))
  const saved = JSON.parse(await readFile(ledger.file, 'utf8'))
  assert.equal(saved.workspaces['d:/workspace/one'].sessions[0].lastSummary, 'latest')
})

test('handles an empty live session list', async (t) => {
  const root = await workspace(t)
  const ledger = createResidentSessionLedger({ root, sessions: () => ({ list: () => [] }) })
  await ledger.open()
  await ledger.register()
  assert.deepEqual(ledger.list(), { version: 1, workspaces: {} })
})

test('stop before open does not overwrite an existing ledger', async (t) => {
  const root = await workspace(t)
  const file = path.join(root, 'sessions.json')
  const sentinel = {
    version: 1,
    workspaces: {
      'd:/workspace/one': {
        sessions: [{
          id: 'keep-me',
          agent: 'unknown',
          title: '',
          taskId: null,
          designRef: null,
          state: 'active',
          lastSummary: 'sentinel',
          lastActive: null,
        }],
      },
    },
  }
  await writeFile(file, JSON.stringify(sentinel), 'utf8')
  const ledger = createResidentSessionLedger({ root })
  const opening = ledger.open()
  ledger.stop()
  await opening
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), sentinel)
})

test('falls back to an empty ledger when the file is corrupt', async (t) => {
  const root = await workspace(t)
  await writeFile(path.join(root, 'sessions.json'), '{not json', 'utf8')
  const warnings = []
  const ledger = createResidentSessionLedger({
    root,
    logger: { warn: (...args) => warnings.push(args) },
  })

  await ledger.open()
  assert.deepEqual(ledger.list(), { version: 1, workspaces: {} })
  assert.equal(warnings.length, 1)

  ledger.recordEvent(session('a', 'd:/workspace/one'), {
    type: 'turn/end',
    data: {},
  })
  await ledger.flush()
  assert.equal(ledger.list().workspaces['d:/workspace/one'].sessions.length, 1)
})

test('rejects malformed persisted ledgers', () => {
  assert.throws(() => parseSessionLedger({ version: 2, workspaces: {} }), /unsupported/)
  assert.throws(() => parseSessionLedger({ version: 1, workspaces: { x: {} } }), /sessions array/)
})

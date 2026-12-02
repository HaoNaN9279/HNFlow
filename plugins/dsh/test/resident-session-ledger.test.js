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

test('canonical workspaces use forward slashes', () => {
  assert.equal(canonicalWorkspace('D:/workspace/HNFlow'), 'D:/workspace/HNFlow')
  assert.equal(canonicalWorkspace(''), '')
})

test('registers live sessions by workspace', async (t) => {
  const root = await workspace(t)
  const ledger = createResidentSessionLedger({
    root,
    sessions: () => ({
      list: () => [
        session('a', 'D:/workspace/one'),
        session('b', 'D:/workspace/two'),
        session('c', 'D:/workspace/one'),
      ],
    }),
    sessionTitle: () => ({ get: (item) => `T · ${item.id}` }),
    now: () => '2026-12-02T00:00:00.000Z',
    debounceMs: 1,
  })

  await ledger.open()
  await ledger.register()
  await ledger.flush()

  const data = ledger.list()
  assert.deepEqual(data.workspaces['D:/workspace/one'].sessions.map((item) => item.id), ['a', 'c'])
  assert.equal(data.workspaces['D:/workspace/one'].sessions[0].agent, 'hephaestus')
  assert.equal(data.workspaces['D:/workspace/one'].sessions[0].title, 'T · a')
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

  assert.equal(ledger.recordEvent(session('a', 'D:/workspace/one'), {
    type: 'user/message',
    data: { content: [{ type: 'text', text: 'hello' }] },
    time: Date.parse('2026-12-02T01:00:00.000Z'),
  }), true)
  ledger.recordEvent(session('a', 'D:/workspace/one'), {
    type: 'assistant/message',
    data: { message: { content: [{ type: 'text', text: 'done' }] } },
    time: Date.parse('2026-12-02T01:01:00.000Z'),
  })
  ledger.recordEvent(session('a', 'D:/workspace/one'), {
    type: 'turn/end',
    data: {},
    time: Date.parse('2026-12-02T01:02:00.000Z'),
  })
  await ledger.flush()

  const item = ledger.list().workspaces['D:/workspace/one'].sessions[0]
  assert.equal(item.lastSummary, 'done')
  assert.equal(item.lastActive, '2026-12-02T01:02:00.000Z')

  const saved = JSON.parse(await readFile(ledger.file, 'utf8'))
  assert.equal(saved.workspaces['D:/workspace/one'].sessions[0].lastSummary, 'done')
})

test('keeps at most one entry per session and 500 characters', async (t) => {
  const root = await workspace(t)
  const ledger = createResidentSessionLedger({ root, debounceMs: 1 })
  await ledger.open()
  const long = 'x'.repeat(700)

  ledger.recordEvent(session('a', 'D:/workspace/one'), {
    type: 'assistant/message',
    data: { message: { content: long } },
  })
  ledger.recordEvent(session('a', 'D:/workspace/one'), {
    type: 'assistant/message',
    data: { message: { content: 'short' } },
  })
  await ledger.flush()

  const items = ledger.list().workspaces['D:/workspace/one'].sessions
  assert.equal(items.length, 1)
  assert.equal(items[0].lastSummary, 'short')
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

  ledger.recordEvent(session('a', 'D:/workspace/one'), {
    type: 'turn/end',
    data: {},
  })
  await ledger.flush()
  assert.equal(ledger.list().workspaces['D:/workspace/one'].sessions.length, 1)
})

test('rejects malformed persisted ledgers', () => {
  assert.throws(() => parseSessionLedger({ version: 2, workspaces: {} }), /unsupported/)
  assert.throws(() => parseSessionLedger({ version: 1, workspaces: { x: {} } }), /sessions array/)
})

import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { createResidentObserver, messageText } from '../lib/resident/observer.js'
import { createResidentStore } from '../lib/resident/store.js'

async function harness(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'resident-observer-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const store = createResidentStore({ root, now: () => '2026-11-28T00:00:00.000Z' })
  await store.open()
  const task = await store.createTask({ title: 'Ship it' })
  await store.updateTask(task.id, { worker: { sessionId: 'worker-1' } })
  const observer = createResidentObserver({
    store,
    sessionTitle: () => ({ get: () => 'Fix the bug' }),
    debounceMs: 10,
  })
  return { store, task, observer }
}

test('observer records only the last bounded summary for a task session', async (t) => {
  const { store, task, observer } = await harness(t)
  observer.handle({ id: 'worker-1' }, {
    type: 'turn/start',
    data: { turn: 2 },
    time: Date.parse('2026-11-28T00:00:01.000Z'),
  })
  observer.handle({ id: 'worker-1' }, {
    type: 'user/message',
    data: { content: [{ type: 'text', text: 'look at this' }] },
    time: Date.parse('2026-11-28T00:00:02.000Z'),
  })
  observer.handle({ id: 'worker-1' }, {
    type: 'assistant/message',
    data: { message: { content: [{ type: 'text', text: 'x'.repeat(700) }] } },
    time: Date.parse('2026-11-28T00:00:03.000Z'),
  })
  observer.handle({ id: 'worker-1' }, {
    type: 'turn/end',
    data: { turn: 2 },
    time: Date.parse('2026-11-28T00:00:04.000Z'),
  })
  observer.handle({ id: 'foreign' }, { type: 'user/message', data: { content: 'nope' } })
  await observer.flush()

  const stored = await store.getTask(task.id)
  assert.equal(stored.chat.lastUser, 'look at this')
  assert.equal(stored.chat.lastAssistant.length, 500)
  assert.equal(stored.chat.lastEventType, 'assistant/message')
  assert.equal(stored.progress.phase, 'idle')
  assert.equal(stored.progress.running, false)
  assert.equal(stored.progress.turn, 2)
  assert.equal(stored.worker.running, false)
  assert.equal(stored.worker.title, 'Fix the bug')
})

test('a late flush cannot overwrite a settled final report', async (t) => {
  const { store, task, observer } = await harness(t)
  observer.handle({ id: 'worker-1' }, {
    type: 'assistant/message',
    data: { message: { content: [{ type: 'text', text: 'STALE' }] } },
    time: Date.parse('2026-11-28T00:00:40.000Z'),
  })
  await store.finalizeTask(task.id, {
    status: 'done',
    report: 'FINAL',
    unread: false,
    telemetry: {
      chat: { lastAssistant: 'FINAL', lastEventType: 'done' },
      progress: { phase: 'idle', running: false },
      worker: { running: false },
    },
  })
  await observer.flush()

  const stored = await store.getTask(task.id)
  assert.equal(stored.chat.lastAssistant, 'FINAL')
  assert.equal(stored.progress.phase, 'idle')
  assert.equal(stored.progress.running, false)
})

test('a blocked task keeps its timeout report against a late flush', async (t) => {
  const { store, task, observer } = await harness(t)
  observer.handle({ id: 'worker-1' }, {
    type: 'assistant/message',
    data: { message: { content: [{ type: 'text', text: 'STALE' }] } },
    time: Date.parse('2026-11-28T00:00:50.000Z'),
  })
  await store.finalizeTask(task.id, {
    status: 'blocked',
    report: 'TIMEOUT',
    unread: true,
    telemetry: {
      chat: { lastAssistant: 'TIMEOUT', lastEventType: 'blocked' },
      progress: { phase: 'idle', running: false },
      worker: { running: false },
    },
  })
  await observer.flush()

  const stored = await store.getTask(task.id)
  assert.equal(stored.status, 'blocked')
  assert.equal(stored.chat.lastAssistant, 'TIMEOUT')
  assert.equal(stored.progress.phase, 'idle')
})

test('resident session events do not overwrite worker progress', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'resident-observer-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const store = createResidentStore({ root, now: () => '2026-11-28T00:00:00.000Z' })
  await store.open()
  const task = await store.createTask({ title: 'Ship it' })
  await store.updateTask(task.id, { worker: { sessionId: 'worker-1' }, residentSessionId: 'resident-1' })
  const observer = createResidentObserver({
    store,
    sessionTitle: () => ({ get: (session) => (session.id === 'resident-1' ? 'Zeus' : 'Fix the bug') }),
    debounceMs: 10,
  })

  observer.handle({ id: 'worker-1' }, {
    type: 'turn/start',
    data: { turn: 7 },
    time: Date.parse('2026-11-28T00:00:30.000Z'),
  })
  await observer.flush()
  observer.handle({ id: 'resident-1' }, {
    type: 'assistant/message',
    data: { message: { content: [{ type: 'text', text: 'talking to the user' }] } },
    time: Date.parse('2026-11-28T00:00:31.000Z'),
  })
  observer.handle({ id: 'resident-1' }, {
    type: 'turn/end',
    data: { turn: 9 },
    time: Date.parse('2026-11-28T00:00:32.000Z'),
  })
  await observer.flush()

  const stored = await store.getTask(task.id)
  assert.equal(stored.worker.title, 'Fix the bug')
  assert.equal(stored.worker.running, true)
  assert.equal(stored.progress.phase, 'running')
  assert.equal(stored.progress.turn, 7)
  assert.equal(stored.chat.lastAssistant, 'talking to the user')
})

test('observer tracks approval waits and failed turns without copying the error', async (t) => {
  const { store, task, observer } = await harness(t)
  observer.handle({ id: 'worker-1' }, {
    type: 'approval/asked',
    data: { id: 'A-1' },
    time: Date.parse('2026-11-28T00:00:10.000Z'),
  })
  await observer.flush()
  let stored = await store.getTask(task.id)
  assert.equal(stored.progress.phase, 'waiting-approval')

  observer.handle({ id: 'worker-1' }, {
    type: 'turn/end',
    data: { turn: 3, reason: { kind: 'error', error: { code: 'UNKNOWN', message: 'boom' } } },
    time: Date.parse('2026-11-28T00:00:11.000Z'),
  })
  await observer.flush()
  stored = await store.getTask(task.id)
  assert.equal(stored.progress.phase, 'error')
  assert.equal(stored.chat.lastAssistant, '')
})

test('observer keeps chat and progress across separate debounce windows', async (t) => {
  const { store, task, observer } = await harness(t)
  observer.handle({ id: 'worker-1' }, {
    type: 'turn/start',
    data: { turn: 4 },
    time: Date.parse('2026-11-28T00:00:20.000Z'),
  })
  await observer.flush()
  observer.handle({ id: 'worker-1' }, {
    type: 'user/message',
    data: { content: 'hi' },
    time: Date.parse('2026-11-28T00:00:21.000Z'),
  })
  observer.handle({ id: 'worker-1' }, {
    type: 'assistant/message',
    data: { message: { content: 'yo' } },
    time: Date.parse('2026-11-28T00:00:22.000Z'),
  })
  await observer.flush()
  observer.handle({ id: 'worker-1' }, {
    type: 'assistant/message',
    data: { message: { content: [{ type: 'tool_call' }] } },
    time: Date.parse('2026-11-28T00:00:23.000Z'),
  })
  await observer.flush()
  observer.handle({ id: 'worker-1' }, {
    type: 'turn/end',
    data: { turn: 4 },
    time: Date.parse('2026-11-28T00:00:24.000Z'),
  })
  await observer.flush()

  const stored = await store.getTask(task.id)
  assert.equal(stored.chat.lastUser, 'hi')
  assert.equal(stored.chat.lastAssistant, 'yo')
  assert.equal(stored.progress.turn, 4)
  assert.equal(stored.progress.phase, 'idle')
})

test('an empty backfill and a settled task do not clear the card', async (t) => {
  const { store, task } = await harness(t)
  await store.updateTelemetry(task.id, {
    chat: { lastUser: 'keep me', lastAssistant: 'and me' },
    progress: { phase: 'running', running: true, turn: 4 },
  })
  const observer = createResidentObserver({
    store,
    sessions: () => ({ get: () => ({ ownEvents: () => [] }) }),
    debounceMs: 10,
  })
  await observer.backfill()
  let stored = await store.getTask(task.id)
  assert.equal(stored.chat.lastUser, 'keep me')
  assert.equal(stored.chat.lastAssistant, 'and me')
  assert.equal(stored.progress.running, true)

  await store.updateTask(task.id, { status: 'done' })
  observer.handle({ id: 'worker-1' }, {
    type: 'user/message',
    data: { content: 'after done' },
    time: Date.parse('2026-11-28T00:00:25.000Z'),
  })
  await observer.flush()
  stored = await store.getTask(task.id)
  assert.equal(stored.chat.lastUser, 'keep me')
})

test('a legacy string worker is observed and not overwritten by telemetry', async (t) => {
  const { store, task } = await harness(t)
  await store.updateTask(task.id, { worker: 'legacy-1' })
  const observer = createResidentObserver({ store, debounceMs: 10 })
  observer.handle({ id: 'legacy-1' }, {
    type: 'turn/start',
    data: { turn: 5 },
    time: Date.parse('2026-11-28T00:00:24.000Z'),
  })
  await observer.flush()
  const stored = await store.getTask(task.id)
  assert.equal(stored.worker.sessionId, 'legacy-1')
  assert.equal(stored.worker.running, true)
})

test('observer resolves a resident session id too', async (t) => {
  const { store, task, observer } = await harness(t)
  await store.updateTask(task.id, { worker: null, residentSessionId: 'resident-1' })
  observer.handle({ id: 'resident-1' }, {
    type: 'user/message',
    data: { content: [{ type: 'text', text: 'hello' }] },
    time: Date.parse('2026-11-28T00:00:05.000Z'),
  })
  await observer.flush()
  const stored = await store.getTask(task.id)
  assert.equal(stored.chat.lastUser, 'hello')
})

test('observer backfills a live session from ownEvents', async (t) => {
  const { store, task } = await harness(t)
  const observer = createResidentObserver({
    store,
    sessions: () => ({
      get: (id) => id === 'worker-1'
        ? {
            ownEvents: () => [
              { type: 'turn/start', data: { turn: 1 }, time: 1 },
              { type: 'user/message', data: { content: 'backfill me' }, time: 2 },
              { type: 'turn/end', data: { turn: 1 }, time: 3 },
            ],
          }
        : undefined,
    }),
    debounceMs: 10,
  })
  await observer.backfill()
  const stored = await store.getTask(task.id)
  assert.equal(stored.chat.lastUser, 'backfill me')
  assert.equal(stored.progress.phase, 'idle')
})

test('messageText reads text blocks and ignores other modalities', () => {
  assert.equal(messageText({ content: [{ type: 'text', text: 'a' }, { type: 'image' }] }), 'a')
  assert.equal(messageText({ content: 'plain' }), 'plain')
  assert.equal(messageText(null), '')
})

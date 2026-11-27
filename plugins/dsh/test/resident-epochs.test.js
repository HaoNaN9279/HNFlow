/**
 * The resident history surface: manual archive, paginated reads and routes.
 */

import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { createResidentEpochs } from '../lib/resident/epochs.js'
import { createResidentRoutes, RESIDENT_ROUTES } from '../lib/resident/routes.js'
import { createResidentService } from '../lib/resident/service.js'
import { createResidentStore } from '../lib/resident/store.js'

/**
 * Create a temporary root.
 * @param {import('node:test').TestContext} t - test context.
 * @returns {Promise<string>} directory.
 */
async function temporaryRoot(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dsh-resident-epochs-'))
  t.after(async () => {
    await rm(root, { recursive: true, force: true })
  })
  return root
}

/**
 * Build a session whose snapshot has the given messages.
 * @param {{role: 'user' | 'assistant', text: string}[]} messages - messages.
 * @returns {{get: (id: string) => Record<string, any> | null}} sessions.
 */
function fakeSessions(messages) {
  return {
    get(id) {
      if (id !== 's1') return null
      return {
        snapshotEvents() {
          return messages.map((message) => message.role === 'user'
            ? { type: 'user/message', data: { content: [{ type: 'text', text: message.text }] } }
            : { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: message.text }] } } })
        },
      }
    },
  }
}

test('archive writes one segment and read paginates it', async (t) => {
  const root = await temporaryRoot(t)
  const epochs = createResidentEpochs({
    root,
    sessions: () => fakeSessions([
      { role: 'user', text: 'hello\nworld' },
      { role: 'assistant', text: 'hi' },
      { role: 'user', text: 'again' },
    ]),
    now: () => Date.UTC(2026, 0, 1),
  })
  const archived = await epochs.archive('s1')
  assert.equal(archived.id, 1)
  assert.equal(archived.messages, 3)
  const raw = await readFile(path.join(root, 'epochs', '1.md'), 'utf8')
  assert.match(raw, /- user: hello\\nworld/u)
  const listed = await epochs.list()
  assert.equal(listed.length, 1)
  assert.equal(listed[0].summary, 'hello world')
  const first = await epochs.read(1, { limit: 1 })
  assert.deepEqual(first.items, [{ role: 'user', text: 'hello\nworld' }])
  assert.equal(first.nextOffset, 1)
  const second = await epochs.read(1, { offset: 1, limit: 1 })
  assert.deepEqual(second.items, [{ role: 'assistant', text: 'hi' }])
  assert.equal(second.nextOffset, 2)
})

test('archive reports missing sessions, empty segments and malformed files', async (t) => {
  const root = await temporaryRoot(t)
  const epochs = createResidentEpochs({
    root,
    sessions: () => fakeSessions([]),
  })
  await assert.rejects(epochs.archive('nope'), (error) => error.code === 'session-not-found')
  await assert.rejects(epochs.archive('s1'), (error) => error.code === 'session-empty')
  await epochs.open()
  await writeFile(path.join(root, 'epochs', '9.md'), '---\nid: no\n---\n', 'utf8')
  assert.deepEqual(await epochs.list(), [], 'a malformed file must be skipped, not listed')
  await assert.rejects(epochs.read(9), (error) => error.code === 'epoch-invalid')
  await assert.rejects(epochs.read(99), (error) => error.code === 'epoch-missing')
})

test('archive distinguishes a missing session store and preserves backslashes', async (t) => {
  const root = await temporaryRoot(t)
  const bare = createResidentEpochs({ root, sessions: () => undefined })
  await assert.rejects(bare.archive('s1'), (error) => error.code === 'sessions-unavailable')

  const text = 'back\\slash and \\n literal'
  const epochs = createResidentEpochs({
    root,
    sessions: () => fakeSessions([{ role: 'user', text }]),
  })
  await epochs.archive('s1')
  const page = await epochs.read(1)
  assert.equal(page.items[0].text, text)
})

test('concurrent archives allocate distinct ids instead of overwriting', async (t) => {
  const root = await temporaryRoot(t)
  const epochs = createResidentEpochs({
    root,
    sessions: () => fakeSessions([{ role: 'user', text: 'same' }]),
  })
  const [first, second] = await Promise.all([epochs.archive('s1'), epochs.archive('s1')])
  assert.deepEqual([first.id, second.id].sort(), [1, 2])
  assert.equal((await epochs.list()).length, 2)
})

test('the history routes archive, list, page and map missing files to 404', async (t) => {
  const root = await temporaryRoot(t)
  const store = createResidentStore({ root })
  await store.open()
  const epochs = createResidentEpochs({
    root,
    sessions: () => fakeSessions([
      { role: 'user', text: 'one' },
      { role: 'assistant', text: 'two' },
    ]),
  })
  const service = createResidentService({ store, epochs })
  const routes = createResidentRoutes({ service })
  const find = (routePath) => routes.find((entry) => entry.path === routePath)

  const archived = await find(RESIDENT_ROUTES.archive).fetch(new Request('http://host/api/resident/archive', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 's1' }),
  }))
  assert.equal(archived.status, 200)
  assert.equal((await archived.json()).epoch.id, 1)

  const listed = await find(RESIDENT_ROUTES.epochs).fetch(new Request('http://host/api/resident/epochs?limit=5'))
  assert.equal(listed.status, 200)
  assert.equal((await listed.json()).epochs.length, 1)

  const page = await find(RESIDENT_ROUTES.epoch).fetch(new Request('http://host/api/resident/epoch?id=1&limit=1'))
  assert.equal(page.status, 200)
  const pageBody = await page.json()
  assert.equal(pageBody.epoch.items.length, 1)
  assert.equal(pageBody.epoch.nextOffset, 1)

  const missing = await find(RESIDENT_ROUTES.epoch).fetch(new Request('http://host/api/resident/epoch?id=99'))
  assert.equal(missing.status, 404)
  assert.equal((await missing.json()).code, 'epoch-missing')

  const badId = await find(RESIDENT_ROUTES.epoch).fetch(new Request('http://host/api/resident/epoch?id=x'))
  assert.equal(badId.status, 400)

  const scientificId = await find(RESIDENT_ROUTES.epoch).fetch(new Request('http://host/api/resident/epoch?id=1e3'))
  assert.equal(scientificId.status, 400)

  const zeroLimit = await find(RESIDENT_ROUTES.epochs).fetch(new Request('http://host/api/resident/epochs?limit=0'))
  assert.equal(zeroLimit.status, 400)
  assert.equal((await zeroLimit.json()).code, 'field-required')

  const unknownSession = await find(RESIDENT_ROUTES.archive).fetch(new Request('http://host/api/resident/archive', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 'missing' }),
  }))
  assert.equal(unknownSession.status, 404)
  assert.equal((await unknownSession.json()).code, 'session-not-found')

  const notJson = await find(RESIDENT_ROUTES.archive).fetch(new Request('http://host/api/resident/archive', {
    method: 'POST',
    body: 'not json',
  }))
  assert.equal(notJson.status, 400)
  assert.equal((await notJson.json()).code, 'invalid-json')
})

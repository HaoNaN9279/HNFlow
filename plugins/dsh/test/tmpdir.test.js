/**
 * The workspace scratch directory: one place, measurable, removable, and never
 * followed out of the workspace (ADR-0008).
 */

import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { cleanTmp, formatTmpClean, formatTmpScan, scanTmp, scratchRoot } from '../lib/tmpdir.js'

/**
 * Create an isolated workspace.
 * @returns {Promise<string>} directory.
 */
async function workspace() {
  return await mkdtemp(path.join(os.tmpdir(), 'hnflow-scratch-'))
}

/**
 * Write one file, creating its parents.
 * @param {string} target - file path.
 * @param {string} [text] - contents.
 * @returns {Promise<void>} resolves when written.
 */
async function write(target, text = 'x') {
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, text)
}

test('the scratch root sits under the workspace', async () => {
  const cwd = await workspace()
  assert.equal(scratchRoot(cwd), path.join(path.resolve(cwd), '.hnflow', 'tmp'))
})

test('scanning a missing directory says so', async () => {
  const cwd = await workspace()
  const document = await scanTmp(cwd)
  assert.equal(document.exists, false)
  assert.deepEqual(document.entries, [])
  assert.match(formatTmpScan(document), /does not exist/)
})

test('scanning counts nested files', async () => {
  const cwd = await workspace()
  await write(path.join(scratchRoot(cwd), 'T0001', 'a.txt'), '12345')
  await write(path.join(scratchRoot(cwd), 'T0001', 'nested', 'b.txt'), '123')
  const document = await scanTmp(cwd)
  assert.deepEqual(document.entries.map((entry) => entry.name), ['T0001'])
  assert.equal(document.entries[0].kind, 'dir')
  assert.equal(document.files, 2)
  assert.equal(document.bytes, 8)
})

test('a dry run lists entries without deleting them', async () => {
  const cwd = await workspace()
  const entry = path.join(scratchRoot(cwd), 'adhoc')
  await write(path.join(entry, 'draft.txt'))
  const document = await cleanTmp(cwd)
  assert.equal(document.dryRun, true)
  assert.deepEqual(document.deleted, ['adhoc'])
  assert.equal(document.files, 1)
  assert.equal((await readFile(path.join(entry, 'draft.txt'), 'utf8')).length, 1)
  assert.match(formatTmpClean(document), /would delete/)
})

test('clean deletes every entry', async () => {
  const cwd = await workspace()
  const root = scratchRoot(cwd)
  await write(path.join(root, 'T0001', 'a.txt'))
  await write(path.join(root, 'pytest', 'b.txt'))
  await write(path.join(root, 'loose.txt'))
  const document = await cleanTmp(cwd, { apply: true })
  assert.deepEqual(document.deleted, ['T0001', 'loose.txt', 'pytest'])
  assert.equal(document.files, 3)
  assert.deepEqual(document.skipped, [])
})

test('clean never follows a link out of the workspace', async (t) => {
  const cwd = await workspace()
  const outside = path.join(cwd, 'outside')
  await write(path.join(outside, 'keep.txt'))
  const root = scratchRoot(cwd)
  await mkdir(root, { recursive: true })
  try {
    await symlink(outside, path.join(root, 'escape'), 'junction')
  } catch {
    t.skip('links unavailable on this host')
    return
  }
  const document = await cleanTmp(cwd, { apply: true })
  assert.deepEqual(document.deleted, [])
  assert.deepEqual(document.skipped, [{ name: 'escape', reason: 'link' }])
  assert.equal((await readFile(path.join(outside, 'keep.txt'), 'utf8')).length, 1)
})

test('an empty scratch directory reports empty', async () => {
  const cwd = await workspace()
  await mkdir(scratchRoot(cwd), { recursive: true })
  const document = await cleanTmp(cwd, { apply: true })
  assert.match(formatTmpClean(document), /empty/)
  await rm(cwd, { recursive: true, force: true })
})

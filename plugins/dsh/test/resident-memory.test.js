/**
 * Resident memory: index-first search, grep fallback and bounded reads.
 *
 * The module runs on a real temporary directory; no model or HTTP server is
 * involved. Cases pin the behaviours the resident prompt relies on.
 */

import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, stat, unlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { createResidentMemory, parseMemoryIndex } from '../lib/resident/memory.js'
import { createResidentMemoryTools } from '../lib/resident/memory-tools.js'
import { createResidentService } from '../lib/resident/service.js'

/**
 * Create a temporary memory root.
 * @param {import('node:test').TestContext} t - test context.
 * @returns {Promise<string>} absolute root.
 */
async function memoryRoot(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dsh-memory-'))
  t.after(async () => {
    await rm(root, { recursive: true, force: true })
  })
  return root
}

test('open creates the fixed tree, seed files and a sorted index', async (t) => {
  const root = await memoryRoot(t)
  const memory = createResidentMemory({ root })
  await memory.open()
  assert.deepEqual(await memory.listFiles(), ['machine.md', 'user.md'])
  const index = parseMemoryIndex(await readFile(path.join(root, 'index.md'), 'utf8'))
  assert.deepEqual(index.map((entry) => entry.path), ['machine.md', 'user.md'])
  assert.match(index[0].keywords, /machine/u)
})

test('index hits return a pointer and read returns the section', async (t) => {
  const root = await memoryRoot(t)
  const memory = createResidentMemory({ root })
  await memory.open()
  await mkdir(path.join(root, 'projects'), { recursive: true })
  await writeFile(path.join(root, 'projects', 'demo.md'), [
    '---',
    'id: demo',
    'scope: project',
    'tags: [deploy, vercel]',
    'summary: demo deployment notes',
    '---',
    '',
    '# Demo',
    '',
    'Deploy uses vercel and the staging alias.',
  ].join('\n'))
  await memory.rebuildIndex()

  const result = await memory.search('deploy')
  assert.equal(result.mode, 'index')
  assert.equal(result.hits[0].path, 'projects/demo.md')
  assert.equal(result.hits[0].summary, 'demo deployment notes')
  assert.ok(result.hits[0].line > 0)
  const section = await memory.read(result.hits[0].path, { line: result.hits[0].line })
  assert.match(section.content, /Deploy uses vercel/u)
})

test('a body-only term falls back to grep and the index follows file changes', async (t) => {
  const root = await memoryRoot(t)
  const memory = createResidentMemory({ root })
  await memory.open()
  await mkdir(path.join(root, 'procedures'), { recursive: true })
  const extra = path.join(root, 'procedures', 'release.md')
  await writeFile(extra, '# Release\n\nRun the xylophone check before tagging.\n')

  const before = parseMemoryIndex(await readFile(path.join(root, 'index.md'), 'utf8'))
  assert.equal(before.length, 2)
  const result = await memory.search('xylophone')
  assert.equal(result.mode, 'grep')
  assert.equal(result.hits[0].path, 'procedures/release.md')

  const after = parseMemoryIndex(await readFile(path.join(root, 'index.md'), 'utf8'))
  assert.equal(after.length, 3)
  await unlink(extra)
  await memory.search('vercel')
  const removed = parseMemoryIndex(await readFile(path.join(root, 'index.md'), 'utf8'))
  assert.equal(removed.length, 2)
})

test('read refuses traversal, absolute paths and the generated index', async (t) => {
  const root = await memoryRoot(t)
  const memory = createResidentMemory({ root })
  await memory.open()
  await assert.rejects(memory.read('../outside.md'), { code: 'path-invalid' })
  await assert.rejects(memory.read('/etc/passwd'), { code: 'path-invalid' })
  await assert.rejects(memory.read('index.md'), { code: 'path-invalid' })
  await assert.rejects(memory.read('nested/../../outside.md'), { code: 'path-invalid' })
})

test('the memory tools return pointers, one section and readable errors', async (t) => {
  const root = await memoryRoot(t)
  const memory = createResidentMemory({ root })
  await memory.open()
  await writeFile(path.join(root, 'user.md'), '---\nid: user\nscope: user\ntags: [preference]\n---\n\nPrefers short answers.\n')
  await memory.rebuildIndex()
  const [search, read] = createResidentMemoryTools({ memory })

  const found = await search.execute({ query: 'preference' }, {})
  assert.match(found, /user\.md:\d+/u)
  assert.match(found, /via index/u)
  const section = await read.execute({ path: 'user.md', line: 1 }, {})
  assert.match(section, /Prefers short answers/u)
  assert.match(await read.execute({ path: '../x.md' }, {}), /error path-invalid/u)
  assert.match(await search.execute({ query: '   ' }, {}), /error field-required/u)
})

test('a path-only index match does not hide the body grep', async (t) => {
  const root = await memoryRoot(t)
  const memory = createResidentMemory({ root })
  await memory.open()
  await writeFile(path.join(root, 'projects', 'deploy.md'), '# Notes\n\nNothing relevant here.\n')
  await writeFile(path.join(root, 'procedures', 'release.md'), '# Release\n\nRun deploy twice.\n')
  await memory.rebuildIndex()

  const result = await memory.search('deploy')
  assert.equal(result.mode, 'grep')
  assert.deepEqual(result.hits.map((hit) => hit.path), ['procedures/release.md'])
})

test('nested index files stay readable and the root index is case-insensitive', async (t) => {
  const root = await memoryRoot(t)
  const memory = createResidentMemory({ root })
  await memory.open()
  await writeFile(path.join(root, 'projects', 'index.md'), '# Project index\n\nlocal notes.\n')
  await memory.rebuildIndex()
  assert.ok((await memory.listFiles()).includes('projects/index.md'))
  assert.match((await memory.read('projects/index.md')).content, /local notes/u)
  await assert.rejects(memory.read('INDEX.md'), { code: 'path-invalid' })
})

test('read refuses Windows absolute and UNC paths', async (t) => {
  const root = await memoryRoot(t)
  const memory = createResidentMemory({ root })
  await memory.open()
  await assert.rejects(memory.read('C:\\x.md'), { code: 'path-invalid' })
  await assert.rejects(memory.read('\\\\server\\share\\x.md'), { code: 'path-invalid' })
})

test('the index is not rewritten when the file set is unchanged', async (t) => {
  const root = await memoryRoot(t)
  const memory = createResidentMemory({ root })
  await memory.open()
  const index = path.join(root, 'index.md')
  const before = await stat(index)
  await new Promise((resolve) => setTimeout(resolve, 20))
  await memory.search('user')
  const after = await stat(index)
  assert.equal(after.mtimeMs, before.mtimeMs)
})

test('a deleted index is rebuilt before the next search', async (t) => {
  const root = await memoryRoot(t)
  const memory = createResidentMemory({ root })
  await memory.open()
  await unlink(path.join(root, 'index.md'))
  const result = await memory.search('user')
  assert.equal(result.mode, 'index')
  assert.ok((await readFile(path.join(root, 'index.md'), 'utf8')).includes('user.md'))
})

test('service.open calls memory.open once across repeated opens', async () => {
  let opens = 0
  const service = createResidentService({
    store: { open: async () => {} },
    memory: { open: async () => { opens += 1 } },
  })
  await service.open()
  await service.open()
  assert.equal(opens, 1)
})

test('read caps one section and summary caps the user note', async (t) => {
  const root = await memoryRoot(t)
  const memory = createResidentMemory({ root })
  await memory.open()
  await writeFile(path.join(root, 'episodes', '2026-11.md'), `# Episodes\n\n${'中'.repeat(2000)}😀\n`)
  const section = await memory.read('episodes/2026-11.md', { line: 1 })
  assert.equal(section.truncated, true)
  assert.ok(Buffer.byteLength(section.content) <= 2048)
  assert.ok(!section.content.includes('\uFFFD'))

  await writeFile(path.join(root, 'user.md'), `---\nid: user\nscope: user\n---\n\n${'中'.repeat(1000)}😀`)
  assert.ok(Buffer.byteLength(await memory.summary()) <= 1536)
  assert.ok(Buffer.byteLength(memory.summarySync()) <= 1536)
  assert.ok(!(await memory.summary()).includes('\uFFFD'))
  assert.ok(!memory.summarySync().includes('\uFFFD'))
})

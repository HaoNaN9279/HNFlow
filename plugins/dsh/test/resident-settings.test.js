/**
 * Resident settings: the page document, path validation and the live memory
 * root switch. Real temporary directories only; no host process involved.
 */

import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { createResidentMemory } from '../lib/resident/memory.js'
import { createResidentRoutes } from '../lib/resident/routes.js'
import { createResidentSettings } from '../lib/resident/settings.js'

/**
 * Create a temporary resident root.
 * @param {import('node:test').TestContext} t - test context.
 * @returns {Promise<string>} absolute root.
 */
async function residentRoot(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'dsh-resident-settings-'))
  t.after(async () => {
    await rm(root, { recursive: true, force: true })
  })
  return root
}

/**
 * Build a settings store and its bound memory.
 * @param {string} root - resident root.
 * @returns {Promise<{settings: Record<string, any>, memory: Record<string, any>}>} wiring.
 */
async function settingsFor(root) {
  const settings = createResidentSettings({
    root,
    fallbackWorkspaceDir: path.join(root, 'workspace'),
    env: {},
  })
  const memory = createResidentMemory({ root: settings.memoryDir() })
  settings.attach(memory)
  await memory.open()
  return { settings, memory }
}

test('the default view points at the workspace memory tree', async (t) => {
  const root = await residentRoot(t)
  const { settings } = await settingsFor(root)
  const view = settings.current()
  assert.equal(view.workspaceDir, '')
  assert.equal(view.workspaceDirEffective, path.join(root, 'workspace'))
  assert.equal(view.memoryDir, '')
  assert.equal(view.allowInRepo, false)
  assert.equal(view.memoryDirEffective, path.join(root, 'workspace', 'zeus', 'memory'))
  assert.equal(view.memoryDirSource, 'default')
  assert.equal(view.envOverride, false)
  assert.equal(await stat(path.join(root, 'workspace', 'zeus', 'memory', 'user.md')).then(() => true), true)
})

test('saving an absolute directory switches the live memory root', async (t) => {
  const root = await residentRoot(t)
  const target = path.join(root, 'elsewhere', 'memory')
  const { settings, memory } = await settingsFor(root)
  const view = await settings.save({ memoryDir: target })
  assert.equal(view.memoryDir, target)
  assert.equal(view.memoryDirEffective, target)
  assert.equal(view.memoryDirSource, 'settings')
  assert.equal(memory.rootPath(), target)
  assert.equal(await stat(path.join(target, 'user.md')).then(() => true), true)
  const stored = JSON.parse(await readFile(path.join(root, 'config.json'), 'utf8'))
  assert.equal(stored.memoryDir, target)
  const reloaded = createResidentSettings({ root, env: {} })
  assert.equal(reloaded.memoryDir(), target)
  assert.deepEqual(reloaded.readSync(), { workspaceDir: '', memoryDir: target, allowInRepo: false })
})

test('saving a workspace directory creates the Zeus tree and moves memory', async (t) => {
  const root = await residentRoot(t)
  const target = path.join(root, 'new-workspace')
  const { settings, memory } = await settingsFor(root)
  const view = await settings.save({ workspaceDir: target })
  assert.equal(view.workspaceDir, target)
  assert.equal(view.workspaceDirEffective, target)
  assert.equal(view.zeusDir, path.join(target, 'zeus'))
  assert.equal(view.memoryDirEffective, path.join(target, 'zeus', 'memory'))
  assert.equal(memory.rootPath(), path.join(target, 'zeus', 'memory'))
  for (const name of ['work', 'memory', 'tmp']) {
    assert.equal(await stat(path.join(target, 'zeus', name)).then(() => true), true)
  }
  const stored = JSON.parse(await readFile(path.join(root, 'config.json'), 'utf8'))
  assert.equal(stored.workspaceDir, target)
  await assert.rejects(settings.save({ workspaceDir: 'relative' }), { code: 'workspace-dir-invalid' })
  await assert.rejects(settings.save({ workspaceDir: 7 }), { code: 'settings-invalid' })
})

test('invalid and repository paths are rejected before any write', async (t) => {
  const root = await residentRoot(t)
  const { settings } = await settingsFor(root)
  await assert.rejects(settings.save({ memoryDir: 'relative/memory' }), { code: 'memory-dir-invalid' })
  await assert.rejects(settings.save({ memoryDir: 7 }), { code: 'settings-invalid' })
  await assert.rejects(settings.save({}), { code: 'field-required' })
  await assert.rejects(settings.save({ unknown: true }), { code: 'settings-invalid' })

  const repo = path.join(root, 'repo')
  await mkdir(path.join(repo, '.git'), { recursive: true })
  await assert.rejects(settings.save({ memoryDir: path.join(repo, 'memory') }), { code: 'repo-opt-in-required' })
  const view = await settings.save({ memoryDir: path.join(repo, 'memory'), allowInRepo: true })
  assert.equal(view.allowInRepo, true)
  assert.equal(view.memoryDirEffective, path.join(repo, 'memory'))
})

test('the environment variable wins without losing the saved choice', async (t) => {
  const root = await residentRoot(t)
  const env = { DSH_RESIDENT_MEMORY_DIR: path.join(root, 'env-memory') }
  const settings = createResidentSettings({ root, fallbackWorkspaceDir: path.join(root, 'workspace'), env })
  const memory = createResidentMemory({ root: settings.memoryDir() })
  settings.attach(memory)
  await memory.open()
  const view = await settings.save({ memoryDir: path.join(root, 'saved-memory') })
  assert.equal(view.memoryDir, path.join(root, 'saved-memory'))
  assert.equal(view.memoryDirEffective, path.join(root, 'env-memory'))
  assert.equal(view.envOverride, true)
  assert.equal(memory.rootPath(), path.join(root, 'env-memory'))
})

test('the config route reads and writes the same document', async (t) => {
  const root = await residentRoot(t)
  const { settings } = await settingsFor(root)
  const service = {
    readSettings: async () => settings.current(),
    saveSettings: async (patch) => settings.save(patch),
  }
  const route = createResidentRoutes({ service }).find((entry) => entry.path === '/api/resident/config')
  assert.deepEqual(route.methods, ['GET', 'PUT'])

  const read = await route.fetch(new Request('http://host/api/resident/config'))
  const readBody = await read.json()
  assert.equal(readBody.ok, true)
  assert.equal(readBody.config.memoryDirEffective, path.join(root, 'workspace', 'zeus', 'memory'))

  const write = await route.fetch(new Request('http://host/api/resident/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ memoryDir: path.join(root, 'next'), allowInRepo: false }),
  }))
  assert.equal(write.status, 200)
  const writeBody = await write.json()
  assert.equal(writeBody.config.memoryDir, path.join(root, 'next'))

  const bad = await route.fetch(new Request('http://host/api/resident/config', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ memoryDir: 'nope' }),
  }))
  assert.equal(bad.status, 400)
  assert.equal((await bad.json()).code, 'memory-dir-invalid')
})

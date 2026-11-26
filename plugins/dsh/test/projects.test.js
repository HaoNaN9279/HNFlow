/**
 * The project registry is a machine-local reverse lookup.
 *
 * These tests cover the fallible parts: first/last timestamps, path dedupe,
 * refusing to overwrite a file it cannot understand, and leaving no temp files.
 */

import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { readRegistry, recordProject, registryPath } from '../capability/lib/projects.js'

const posix = (value) => value.replace(/\\/g, '/')

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'hnflow-projects-'))
  const project = path.join(root, 'project')
  await mkdir(project, { recursive: true })
  return { root, project }
}

test('recordProject creates an entry with first and last timestamps', async () => {
  const { root, project } = await fixture()
  try {
    await recordProject({
      repo: root,
      projectDir: project,
      now: new Date('2026-11-26T13:54:05Z'),
    })
    const document = JSON.parse(await readFile(registryPath(root), 'utf8'))
    assert.equal(document.schema_version, 1)
    assert.equal(document.projects.length, 1)
    const entry = document.projects[0]
    assert.equal(entry.path, posix(path.resolve(project)))
    assert.equal(entry.name, 'project')
    assert.equal(entry.hnflow_repo, posix(path.resolve(root)))
    assert.equal(entry.first_seen, '2026-11-26T13:54:05Z')
    assert.equal(entry.last_seen, '2026-11-26T13:54:05Z')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('recordProject updates last_seen and keeps first_seen', async () => {
  const { root, project } = await fixture()
  try {
    await recordProject({
      repo: root,
      projectDir: project,
      now: new Date('2026-11-26T13:54:05Z'),
    })
    await recordProject({
      repo: root,
      projectDir: project,
      now: new Date('2026-11-27T09:00:00Z'),
    })
    const document = await readRegistry(root)
    assert.equal(document.projects.length, 1)
    assert.equal(document.projects[0].first_seen, '2026-11-26T13:54:05Z')
    assert.equal(document.projects[0].last_seen, '2026-11-27T09:00:00Z')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('recordProject sorts entries by path', async () => {
  const { root, project } = await fixture()
  const second = path.join(root, 'z-project')
  await mkdir(second)
  try {
    await recordProject({ repo: root, projectDir: second, now: new Date('2026-11-26T13:54:05Z') })
    await recordProject({ repo: root, projectDir: project, now: new Date('2026-11-26T13:54:05Z') })
    const document = await readRegistry(root)
    assert.deepEqual(
      document.projects.map((entry) => entry.name),
      ['project', 'z-project'],
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('recordProject refuses a corrupt registry and leaves it untouched', async () => {
  const { root, project } = await fixture()
  try {
    await writeFile(registryPath(root), '{broken', 'utf8')
    await assert.rejects(
      recordProject({ repo: root, projectDir: project }),
      /invalid JSON/,
    )
    assert.equal(await readFile(registryPath(root), 'utf8'), '{broken')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('recordProject refuses a future schema version', async () => {
  const { root, project } = await fixture()
  try {
    await writeFile(registryPath(root), '{"schema_version":2,"projects":[]}\n', 'utf8')
    await assert.rejects(
      recordProject({ repo: root, projectDir: project }),
      /unsupported schema_version/,
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('readRegistry returns an empty document when the file is absent', async () => {
  const { root } = await fixture()
  try {
    assert.deepEqual(await readRegistry(root), { schema_version: 1, projects: [] })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('recordProject leaves no temporary file behind', async () => {
  const { root, project } = await fixture()
  try {
    await recordProject({ repo: root, projectDir: project })
    const names = await readdir(root)
    assert.equal(names.includes('projects.local.json'), true)
    assert.equal(names.some((name) => name.endsWith('.tmp')), false)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

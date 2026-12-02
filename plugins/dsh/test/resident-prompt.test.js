import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import {
  RESIDENT_MEMORY_RULES_FILE,
  RESIDENT_PROMPT,
  RESIDENT_RULES_FILE,
  RESIDENT_SOUL_FILE,
} from '../lib/resident/prompt.js'

const soul = readFileSync(RESIDENT_SOUL_FILE, 'utf8').trim()
const rules = readFileSync(RESIDENT_RULES_FILE, 'utf8').trim()
const memory = readFileSync(RESIDENT_MEMORY_RULES_FILE, 'utf8').trim()

test('the resident prompt starts with the Zeus identity, then rules, then memory', () => {
  assert.ok(RESIDENT_PROMPT.startsWith(soul))
  assert.ok(RESIDENT_PROMPT.indexOf(soul) < RESIDENT_PROMPT.indexOf(rules))
  assert.ok(RESIDENT_PROMPT.indexOf(rules) < RESIDENT_PROMPT.indexOf(memory))
  assert.match(soul, /你是 Zeus/u)
  assert.match(soul, /不代答审批/u)
  assert.match(soul, /2–5 句/u)
  assert.match(soul, /不是客服/u)
  assert.doesNotMatch(rules, /1–3 句/u)
  assert.match(rules, /按 SOUL 的身份与说话方式工作/u)
})

test('the resident rules hand design discussion and feedback to Metis', () => {
  assert.match(rules, /## 设计讨论/u)
  assert.match(rules, /## 设计回馈/u)
  assert.match(rules, /`resident_session`/u)
  assert.match(rules, /不逐轮转述/u)
  assert.match(rules, /blocked_on: design/u)
  assert.match(rules, /FAIL\(design\)/u)
})

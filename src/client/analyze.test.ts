import assert from 'node:assert/strict'
import test from 'node:test'

import { findHealthWorkspace, healthAnalysisPrompt, startHealthAnalysis, type AnalyzeHost } from './analyze.ts'

test('finds the health analysis workspace by title', () => {
  const found = findHealthWorkspace([
    { workspaceId: 'a', title: '安全图分析' },
    { workspaceId: 'b', title: '健康分析' },
  ])
  assert.equal(found?.workspaceId, 'b')
  assert.equal(findHealthWorkspace([{ workspaceId: 'a', title: '其它' }]), undefined)
})

test('prompt asks for garmin reads and omits secrets', () => {
  const text = healthAnalysisPrompt('2026-12-23')
  assert.match(text, /2026-12-23/)
  assert.match(text, /garmin_status/)
  assert.match(text, /睡眠/)
  assert.match(text, /HRV/)
  assert.equal(text.includes('GARMIN_PERSONAL_API_KEY'), false)
  assert.equal(/Users\//.test(text), false)
})

test('opens the health workspace session and sends the prompt', async () => {
  const calls: string[] = []
  const host: AnalyzeHost = {
    workspaces: {
      list: {
        getSnapshot: () => ({ phase: 'ready', items: [{ workspaceId: 'health', title: '健康分析' }] }),
        subscribe: () => () => {},
      },
    },
    uiWorkspace: {
      async connectWorkspace(workspaceId) {
        calls.push(`connect:${workspaceId}`)
        return 'session-1'
      },
      openSession(sessionId) {
        calls.push(`open:${sessionId}`)
      },
    },
    sessions: {
      binding(id) {
        calls.push(`bind:${id}`)
        return {
          session: {
            async prompt(content, mode) {
              calls.push(`prompt:${mode}:${content[0]?.text.includes('garmin_status')}`)
              return { ok: true }
            },
          },
        }
      },
    },
  }
  await startHealthAnalysis(host, '2026-12-23')
  assert.deepEqual(calls, ['connect:health', 'open:session-1', 'bind:session-1', 'prompt:queue:true'])
})

test('asks to create the workspace when it is missing', async () => {
  const host: AnalyzeHost = {
    workspaces: {
      list: {
        getSnapshot: () => ({ phase: 'ready', items: [{ workspaceId: 'other', title: '其它' }] }),
        subscribe: () => () => {},
      },
    },
    uiWorkspace: {
      async connectWorkspace() { throw new Error('should not connect') },
      openSession() { throw new Error('should not open') },
    },
    sessions: {
      binding() { return undefined },
    },
  }
  await assert.rejects(startHealthAnalysis(host), /健康分析/)
})

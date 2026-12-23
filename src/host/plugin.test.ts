import assert from 'node:assert/strict'
import test from 'node:test'

import { activityDir, type KeyMaterial } from './client.ts'
import type { GarminApi } from './index.ts'
import { registerTools } from './index.ts'

const material: KeyMaterial = {
  key: 'configured-key-value-not-for-output',
  source: 'file',
  filePath: '/tmp/garmin-personal-api-key',
  readableByOthers: false,
  region: 'cn',
}

test('registers status plus every read endpoint', async () => {
  const tools: Array<{ name: string, execute: (args: unknown, exec: { signal?: AbortSignal }) => Promise<unknown> }> = []
  const calls: string[] = []
  const api: GarminApi = {
    async status() {
      return { expiresAt: '2026-12-14T00:00:00.000Z' }
    },
    async getJson(path, query) {
      calls.push(`${path} ${JSON.stringify(query ?? {})}`)
      return { path }
    },
    async downloadActivity(activityId, directory) {
      calls.push(`download ${activityId} ${directory}`)
      return { path: `${directory}/${activityId}.zip`, bytes: 6 }
    },
  }
  registerTools(definition => tools.push(definition), {
    home: '/tmp/garmin-home',
    now: () => new Date('2026-12-12T16:30:00.000Z'),
    loadKey: async () => material,
    loadRegion: async () => ({ region: 'cn' }),
    createClient: () => api,
  })
  assert.equal(tools.length, 27)
  assert.equal(tools[0]?.name, 'garmin_status')
  assert.equal(new Set(tools.map(tool => tool.name)).size, 27)

  const status = JSON.parse(String(await tools[0]?.execute({}, {}))) as { token: string, keyFile: string }
  assert.equal(status.token, 'ok')
  assert.equal(JSON.stringify(status).includes(material.key), false)

  const sleep = tools.find(tool => tool.name === 'garmin_sleep')
  const text = String(await sleep?.execute({}, {}))
  assert.match(text, /dailySleep/)
  assert.equal(calls[0], '/sleep-service/sleep/dailySleep {"date":"2026-12-13"}')

  const file = tools.find(tool => tool.name === 'garmin_activity_file')
  const saved = JSON.parse(String(await file?.execute({ activityId: '42' }, {}))) as { path: string }
  assert.equal(saved.path, `${activityDir('/tmp/garmin-home')}/42.zip`)
  assert.equal(calls.at(-1), `download 42 ${activityDir('/tmp/garmin-home')}`)
})

test('status reports a missing key without throwing', async () => {
  const tools: Array<{ name: string, execute: Function }> = []
  registerTools(definition => tools.push(definition), {
    loadKey: async () => {
      throw new Error('还没有配置 Personal API Key')
    },
  })
  const status = JSON.parse(String(await tools[0]?.execute({}, {}))) as { configured: boolean, message: string }
  assert.equal(status.configured, false)
  assert.match(status.message, /Personal API Key/)
})

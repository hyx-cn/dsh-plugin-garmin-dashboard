import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'

import type { KeyMaterial } from './client.ts'
import { handleGarmin } from './page.ts'
import { endpointOf, isLocal, type Incoming } from './rpc.ts'
import type { StatusView, TodayView } from '../shared/view.ts'

const KEY = 'k'.repeat(24)

function fakeClient(material?: { seen?: KeyMaterial }) {
  return (value: KeyMaterial) => {
    if (material) material.seen = value
    return {
      async status() {
        return { expiresAt: '2026-12-14T02:00:00.000Z' }
      },
      async getJson(requestPath: string) {
        if (requestPath.includes('dailySleepSummaries')) {
          return [
            { calendarDate: '2026-12-12', sleepTimeSeconds: 25000, sleepScores: { overall: { value: 70 } } },
            { calendarDate: '2026-12-13', sleepTimeSeconds: 26640, sleepScores: { overall: { value: 82 } } },
          ]
        }
        if (requestPath.includes('dailysummaries')) {
          return {
            data: [{
              calendarDate: '2026-12-12',
              movement: { steps: { value: 7000, goal: 10000 } },
              calories: { burnedTotal: 1900 },
              heartRate: { restingValue: 54, minValue: 46, maxValue: 130 },
              stress: { avgLevel: 31 },
              bodyBattery: { latestValue: 48 },
              respiration: { avgValue: 15 },
              pulseOx: { avgValue: 96 },
            }, {
              calendarDate: '2026-12-13',
              movement: { steps: { value: 8432, goal: 10000 } },
              calories: { burnedTotal: 2140 },
              heartRate: { restingValue: 51, minValue: 48, maxValue: 142 },
              stress: { avgLevel: 28 },
              bodyBattery: { latestValue: 36 },
              respiration: { avgValue: 14.6 },
              pulseOx: { avgValue: 97 },
            }],
          }
        }
        if (requestPath.includes('search')) {
          return [
            { activityId: 9, activityName: '晨跑', activityType: { typeKey: 'running' }, startTimeLocal: '2026-12-13 07:12:00', distance: 5200, duration: 1860, movingDuration: 1800, averageSpeed: 2.8, calories: 320, averageHR: 142, maxHR: 168, elevationGain: 24, averageRunningCadenceInStepsPerMinute: 168, aerobicTrainingEffect: 3.2, differenceBodyBattery: -6, locationName: '海淀区' },
            { activityId: 3, activityName: '旧骑行', activityType: { typeKey: 'cycling' }, startTimeLocal: '2026-08-18 18:00:00', distance: 12000, duration: 2400 },
          ]
        }
        throw new Error(`未预期的路径 ${requestPath}`)
      },
    }
  }
}

test('save stores a private key and never returns it', async () => {
  const home = await mkdtemp(path.join(tmpdir(), 'garmin-page-'))
  const seen: { seen?: KeyMaterial } = {}
  try {
    const rejected = await handleGarmin('save', { key: 'short' }, { home, env: {}, createClient: fakeClient() })
    assert.equal(rejected.ok, false)
    const saved = await handleGarmin('save', { key: `  ${KEY}  ` }, {
      home,
      env: {},
      now: () => new Date('2026-12-12T16:30:00.000Z'),
      createClient: fakeClient(seen),
    })
    assert.equal(saved.ok, true)
    assert.equal(JSON.stringify(saved).includes(KEY), false)
    const status = (saved as { value: StatusView }).value
    assert.equal(status.token, 'ok')
    assert.equal(status.message, '已保存，连接正常。')
    assert.equal((await readFile(path.join(home, 'garmin-personal-api-key'), 'utf8')).trim(), KEY)
    assert.equal((await stat(path.join(home, 'garmin-personal-api-key'))).mode & 0o077, 0)
    assert.equal(seen.seen?.source, 'file')

    const today = await handleGarmin('today', {}, {
      home,
      env: {},
      now: () => new Date('2026-12-12T16:30:00.000Z'),
      createClient: fakeClient(),
    })
    assert.equal(today.ok, true)
    const dashboard = (today as { value: TodayView }).value
    assert.equal(dashboard.steps, 8432)
    assert.equal(dashboard.stepGoal, 10000)
    assert.equal(dashboard.sleepScore, 82)
    assert.equal(dashboard.bodyBattery, 36)
    assert.equal(dashboard.pulseOx, 97)
    assert.equal(dashboard.series.steps.length, 7)
    assert.equal(dashboard.series.steps.at(-1)?.value, 8432)
    assert.equal(dashboard.series.steps.at(-2)?.value, 7000)
    assert.equal(dashboard.heat.length, 85)
    assert.equal(dashboard.heat.at(-1)?.steps, 8432)
    assert.equal(dashboard.heat.at(-1)?.calories, 2140)
    assert.equal(dashboard.heat.at(-1)?.activities, 1)
    assert.equal(dashboard.heat[0]?.activities, 0)
    assert.equal(dashboard.heat.reduce((sum, day) => sum + (day.activities ?? 0), 0), 1)
    assert.equal(dashboard.activities.length, 1)
    assert.equal(dashboard.activities[0]?.name, '晨跑')
    assert.equal(dashboard.activities[0]?.type, 'running')
    assert.equal(dashboard.activities[0]?.averageHeartRate, 142)
    assert.equal(dashboard.activities[0]?.calories, 320)
    assert.equal(dashboard.activities[0]?.location, '海淀区')
    const cached = await handleGarmin('cached', {}, { home, env: {} })
    assert.equal(cached.ok, true)
    assert.equal((cached as { value: TodayView }).value.steps, 8432)
    assert.equal((await stat(path.join(home, 'garmin-dashboard.json'))).mode & 0o077, 0)

    const stale = await handleGarmin('today', {}, {
      home,
      env: {},
      now: () => new Date('2026-12-12T16:30:00.000Z'),
      createClient: () => ({
        async status() {
          return { expiresAt: '2026-12-14T02:00:00.000Z' }
        },
        async getJson() {
          throw new Error('佳明暂时不可用')
        },
      }),
    })
    assert.equal(stale.ok, true)
    assert.equal((stale as { value: TodayView }).value.steps, null)
    const kept = await handleGarmin('cached', {}, { home, env: {} })
    assert.equal((kept as { value: TodayView }).value.steps, 8432)

    const cleared = await handleGarmin('clear', {}, { home, env: {}, createClient: fakeClient() })
    assert.equal(cleared.ok, true)
    assert.equal((cleared as { value: StatusView }).value.configured, false)
    await assert.rejects(readFile(path.join(home, 'garmin-personal-api-key'), 'utf8'))
    await assert.rejects(readFile(path.join(home, 'garmin-dashboard.json'), 'utf8'))
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('an environment key stays ahead of the saved file', async () => {
  const home = await mkdtemp(path.join(tmpdir(), 'garmin-page-'))
  const seen: { seen?: KeyMaterial } = {}
  try {
    const saved = await handleGarmin('save', { key: KEY }, {
      home,
      env: { GARMIN_PERSONAL_API_KEY: `${KEY}-env` },
      createClient: fakeClient(seen),
    })
    assert.equal(saved.ok, true)
    const status = (saved as { value: StatusView }).value
    assert.equal(status.keySource, 'env')
    assert.match(status.message ?? '', /环境变量/)
    assert.equal(seen.seen?.key, `${KEY}-env`)
    assert.equal(JSON.stringify(saved).includes(`${KEY}-env`), false)
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('local route helpers accept only the garmin channel', () => {
  assert.equal(endpointOf('/garmin/status'), 'status')
  assert.equal(endpointOf('/garmin/status?x=1'), 'status')
  assert.equal(endpointOf('/other/status'), undefined)
  const local = { headers: { host: '127.0.0.1:9' }, socket: { remoteAddress: '127.0.0.1' } } as Incoming
  assert.equal(isLocal(local), true)
  const remote = { headers: { host: 'example.com' }, socket: { remoteAddress: '8.8.8.8' } } as Incoming
  assert.equal(isLocal(remote), false)
})

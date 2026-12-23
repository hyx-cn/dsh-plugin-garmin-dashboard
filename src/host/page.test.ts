import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'

import type { KeyMaterial } from './client.ts'
import { handleGarmin } from './page.ts'
import { CHANNEL, installGarminChannel } from './rpc.ts'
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
            { calendarDate: '2026-12-13', sleepTimeSeconds: 26640, sleepScores: { overall: { value: 82 } }, sleepStartTimestampLocal: Date.UTC(2026, 11, 12, 23, 10), sleepEndTimestampLocal: Date.UTC(2026, 11, 13, 6, 34), deepSleepSeconds: 4200, lightSleepSeconds: 15000, remSleepSeconds: 5400, awakeSleepSeconds: 2040 },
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
              intensityMinutes: { goal: 150, moderate: 20, vigorous: 5 },
            }, {
              calendarDate: '2026-12-13',
              movement: { steps: { value: 8432, goal: 10000, distanceInMeters: 6240 } },
              calories: { burnedTotal: 2140 },
              heartRate: { restingValue: 51, minValue: 48, maxValue: 142 },
              stress: { avgLevel: 28, restDurationInMillis: 14400000, lowStressDurationInMillis: 10800000, mediumStressDurationInMillis: 7200000, highStressDurationInMillis: 1800000 },
              bodyBattery: { latestValue: 36, chargedValue: 42, drainedValue: 51 },
              respiration: { avgValue: 14.6, minValue: 12.2, maxValue: 17.4 },
              pulseOx: { avgValue: 97, minValue: 93 },
              intensityMinutes: { goal: 150, moderate: 12, vigorous: 8 },
            }],
          }
        }
        if (requestPath.includes('/hrv/daily/')) {
          return {
            hrvSummaries: [
              { calendarDate: '2026-12-12', lastNightAvg: 38, weeklyAvg: 37, status: 'UNBALANCED' },
              { calendarDate: '2026-12-13', lastNightAvg: 42, weeklyAvg: 39, status: 'BALANCED' },
            ],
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
    assert.equal((await readFile(path.join(home, 'garmin-personal-api-region'), 'utf8')).trim(), 'cn')
    assert.equal(status.region, 'cn')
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
    assert.equal(dashboard.sleepStart, '23:10')
    assert.equal(dashboard.sleepEnd, '06:34')
    assert.equal(dashboard.deepSleepSeconds, 4200)
    assert.equal(dashboard.distanceMeters, 6240)
    assert.equal(dashboard.stressHighSeconds, 1800)
    assert.equal(dashboard.bodyBattery, 36)
    assert.equal(dashboard.bodyBatteryCharged, 42)
    assert.equal(dashboard.bodyBatteryDrained, 51)
    assert.equal(dashboard.pulseOx, 97)
    assert.equal(dashboard.pulseOxMin, 93)
    assert.equal(dashboard.respirationMin, 12.2)
    assert.equal(dashboard.intensityMinutes, 58)
    assert.equal(dashboard.intensityGoal, 150)
    assert.equal(dashboard.hrv, 42)
    assert.equal(dashboard.hrvWeeklyAvg, 39)
    assert.equal(dashboard.hrvStatus, 'BALANCED')
    assert.equal(dashboard.series.hrv.at(-1)?.value, 42)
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

test('save can switch the stored region with a matching key', async () => {
  const home = await mkdtemp(path.join(tmpdir(), 'garmin-page-'))
  try {
    const saved = await handleGarmin('save', { key: KEY, region: 'global' }, {
      home,
      env: {},
      createClient: fakeClient(),
    })
    assert.equal(saved.ok, true)
    const status = (saved as { value: StatusView }).value
    assert.equal(status.region, 'global')
    assert.equal(status.baseUrl, 'https://personal.connectapi.garmin.com')
    assert.equal((await readFile(path.join(home, 'garmin-personal-api-region'), 'utf8')).trim(), 'global')
    assert.equal(JSON.stringify(saved).includes(KEY), false)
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

test('dashboard channel is registered through the host connection', async () => {
  const calls: Array<{ channel: string, authority?: string }> = []
  let handler: ((endpoint: string, payload: unknown) => Promise<unknown>) | undefined
  const dispose = installGarminChannel({
    rpc: {
      handle(channel, next, options) {
        calls.push({ channel, authority: options?.authority })
        handler = next
        return () => {}
      },
    },
  }, { home: '/tmp/garmin-missing-home', env: {}, loadKey: async () => { throw new Error('还没有配置 Personal API Key') }, loadRegion: async () => ({ region: 'cn' }) })
  assert.equal(CHANNEL, '/garmin')
  assert.deepEqual(calls, [{ channel: '/garmin', authority: 'loopback' }])
  const result = await handler?.('status', {}) as { ok: boolean, value?: { configured?: boolean } }
  assert.equal(result.ok, true)
  assert.equal(result.value?.configured, false)
  dispose()
})

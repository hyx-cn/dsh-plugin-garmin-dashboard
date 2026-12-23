import assert from 'node:assert/strict'
import test from 'node:test'

import { ENDPOINTS } from './catalog.ts'
import { addDays } from './dates.ts'

const TODAY = '2026-12-13'

function byName(name: string) {
  const endpoint = ENDPOINTS.find(item => item.name === name)
  assert.ok(endpoint, name)
  return endpoint
}

test('covers the official read surface once each', () => {
  assert.equal(ENDPOINTS.length, 26)
  assert.equal(new Set(ENDPOINTS.map(item => item.name)).size, 26)
})

test('default dates use the supplied today and a 7 day window', () => {
  const steps = byName('garmin_steps').build({}, TODAY)
  assert.equal(steps.path, '/usersummary-service/stats/steps/daily/2026-12-07/2026-12-13')
  const sleep = byName('garmin_sleep').build({}, TODAY)
  assert.deepEqual(sleep, { path: '/sleep-service/sleep/dailySleep', query: { date: TODAY } })
  const summaries = byName('garmin_daily_summaries').build({ startDate: '2026-12-01' }, TODAY)
  assert.deepEqual(summaries.query, { startDate: '2026-12-01', endDate: '2026-12-01' })
  const weight = byName('garmin_weight').build({}, TODAY)
  assert.equal(weight.path, '/weight-service/weight/range/2026-12-07/2026-12-13')
  assert.deepEqual(weight.query, { includeAll: 'true' })
  const battery = byName('garmin_body_battery').build({ chunks: 4 }, TODAY)
  assert.equal(battery.query?.chunks, '4')
  const vo2 = byName('garmin_vo2_max').build({ sport: 'RUNNING' }, TODAY)
  assert.equal(vo2.path, '/metrics-service/metrics/maxmet/daily/2026-12-07/2026-12-13')
  assert.equal(vo2.query?.sport, 'RUNNING')
  const cycle = byName('garmin_menstrual_day').build({}, TODAY)
  assert.equal(cycle.path, '/periodichealth-service/menstrualcycle/dayview/2026-12-13')
  assert.deepEqual(cycle.query, { todayDate: TODAY })
})

test('activity search and downloads keep ids in the path', () => {
  const search = byName('garmin_activities').build({ activityType: 'running', limit: 5 }, TODAY)
  assert.equal(search.path, '/activitylist-service/activities/search/activities')
  assert.deepEqual(search.query, { start: '0', limit: '5', activityType: 'running' })
  const detail = byName('garmin_activity').build({ activityId: '12345' }, TODAY)
  assert.equal(detail.path, '/activity-service/activity/12345')
  const file = byName('garmin_activity_file').build({ activityId: '12345' }, TODAY)
  assert.equal(file.download, true)
  assert.equal(file.activityId, '12345')
  assert.throws(() => byName('garmin_activity').build({ activityId: '../1' }, TODAY))
  assert.throws(() => byName('garmin_sleep').build({ date: '2026-02-31' }, TODAY))
  assert.throws(() => byName('garmin_steps').build({
    startDate: '2026-01-01',
    endDate: addDays('2026-01-01', 92),
  }, TODAY))
})

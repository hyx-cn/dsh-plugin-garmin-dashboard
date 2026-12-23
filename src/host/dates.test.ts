import assert from 'node:assert/strict'
import test from 'node:test'

import { addDays, calendarDate, heatStart, inclusiveDays, resolveRange, shanghaiDate } from './dates.ts'
import { compactForModel } from './compact.ts'

test('Beijing dates stay on the China calendar', () => {
  assert.equal(shanghaiDate(new Date('2026-12-12T16:30:00.000Z')), '2026-12-13')
  assert.equal(shanghaiDate(new Date('2026-12-12T15:30:00.000Z')), '2026-12-12')
  assert.equal(calendarDate(new Date('2026-12-12T16:30:00.000Z'), 'America/New_York'), '2026-12-12')
  assert.equal(addDays('2026-12-01', -7), '2026-11-24')
  assert.equal(inclusiveDays('2026-12-07', '2026-12-13'), 7)
  assert.equal(heatStart('2026-12-13'), '2026-09-20')
  assert.equal(inclusiveDays('2026-09-20', '2026-12-13'), 85)
  assert.deepEqual(resolveRange(undefined, undefined, '2026-12-13', 92, 7), {
    start: '2026-12-07',
    end: '2026-12-13',
  })
  assert.throws(() => resolveRange('2026-12-13', '2026-12-01', '2026-12-13', 92, 7))
  assert.throws(() => resolveRange('2026-02-31', '2026-02-31', '2026-12-13', 92, 7))
})

test('long series keep their summary and both ends', () => {
  const samples = Array.from({ length: 30 }, (_, index) => [index, index + 40])
  const compacted = compactForModel({ heartRateValues: samples, resting: 48 })
  assert.equal(compacted && typeof compacted === 'object' && 'heartRateValues' in compacted, true)
  const series = (compacted as { heartRateValues: { total: number, omitted: number, stats: { min: number, max: number }, head: number[][], tail: number[][] } }).heartRateValues
  assert.equal(series.total, 30)
  assert.equal(series.omitted, 14)
  assert.deepEqual(series.stats, { min: 40, max: 69 })
  assert.equal(series.head.length, 12)
  assert.equal(series.tail.length, 4)
  assert.equal((compacted as { resting: number }).resting, 48)

  const rows: Record<string, string> = {}
  for (let index = 0; index < 30; index += 1) rows[`day${index}`] = 'x'.repeat(500)
  const huge = compactForModel(rows)
  assert.equal(huge && typeof huge === 'object' && 'preview' in (huge as object), true)
})

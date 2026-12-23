import assert from 'node:assert/strict'
import test from 'node:test'

import { activityTypeLabel, averageOf, formatClock, formatCount, formatDelta, formatDistance, formatHours, formatHrvStatus, formatPace, formatSaved, formatSigned, formatSleepDelta, formatSpan, formatSpeed, formatWhen, usesSpeed } from './format.ts'

test('formats dashboard numbers in Chinese', () => {
  assert.equal(activityTypeLabel('running'), '跑步')
  assert.equal(activityTypeLabel('custom_type'), 'custom_type')
  assert.equal(formatCount(8432), '8,432')
  assert.equal(formatCount(null), '—')
  assert.equal(formatHours(7 * 3600 + 24 * 60), '7 小时 24 分')
  assert.equal(formatHours(1860), '31 分钟')
  assert.equal(formatSpan(4 * 3600 + 12 * 60), '4时12分')
  assert.equal(formatSpan(40 * 60), '40分')
  assert.equal(formatClock(Date.UTC(2026, 11, 12, 23, 10)), '23:10')
  assert.equal(averageOf([58, 60, null, 62]), 60)
  assert.equal(formatDistance(5200), '5.20 公里')
  assert.equal(formatDistance(12500), '12.5 公里')
  assert.equal(formatWhen('2026-12-13 07:12:00'), '12月13日 07:12')
  assert.equal(formatPace(1000 / 358), '5\'58"')
  assert.equal(formatSpeed(5.33), '19.2 公里/时')
  assert.equal(formatSigned(-10), '−10')
  assert.equal(usesSpeed('cycling'), true)
  assert.match(formatSaved('2026-12-13T12:01:00.000Z') ?? '', /12\/13/)
  assert.equal(usesSpeed('running'), false)
  assert.equal(formatDelta(1090, 980), '较昨日 +110')
  assert.equal(formatDelta(28, 31), '较昨日 −3')
  assert.equal(formatSleepDelta(7 * 3600, 7 * 3600 + 18 * 60), '较昨日 −18 分钟')
  assert.equal(formatHrvStatus('BALANCED'), '平衡')
  assert.equal(formatHrvStatus('UNBALANCED'), '不平衡')
  assert.equal(formatHrvStatus('NONE'), undefined)
})

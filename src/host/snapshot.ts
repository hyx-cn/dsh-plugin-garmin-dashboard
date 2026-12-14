import { ENDPOINTS, type BuiltRequest } from './catalog.ts'
import { addDays, heatStart, inclusiveDays } from './dates.ts'
import type { GarminApi } from './index.ts'
import type { ActivityView, DayPoint, HeatDay, TodayView } from '../shared/view.ts'

function request(name: string, args: Record<string, unknown>, today: string): BuiltRequest {
  const endpoint = ENDPOINTS.find(item => item.name === name)
  if (!endpoint) throw new Error(`缺少接口 ${name}`)
  return endpoint.build(args, today)
}

function record(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  return value as Record<string, unknown>
}

function numberOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function metric(value: unknown): number | null {
  const direct = numberOf(value)
  if (direct != null) return direct
  const row = record(value)
  if (!row) return null
  return numberOf(row.value) ?? numberOf(row.total) ?? numberOf(row.avg)
}

function at(row: Record<string, unknown> | undefined, ...path: string[]): number | null {
  let current: unknown = row
  for (const key of path) current = record(current)?.[key]
  return metric(current)
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined
}

const WINDOW = 7

function rowsOf(value: unknown): Record<string, unknown>[] {
  const list = Array.isArray(value) ? value : record(value)?.data
  if (!Array.isArray(list)) return []
  return list.map(record).filter((item): item is Record<string, unknown> => Boolean(item))
}

function byDate(rows: Record<string, unknown>[]): Map<string, Record<string, unknown>> {
  const map = new Map<string, Record<string, unknown>>()
  for (const row of rows) {
    const date = textOf(row.calendarDate)
    if (date) map.set(date, row)
  }
  return map
}

function goalOf(row: Record<string, unknown> | undefined): number | null {
  let current: unknown = row
  for (const key of ['movement', 'steps']) current = record(current)?.[key]
  return numberOf(record(current)?.goal) ?? numberOf(row?.stepGoal)
}

function sleepSecondsOf(row: Record<string, unknown> | undefined): number | null {
  return numberOf(row?.sleepTimeSeconds)
}

function sleepScoreOf(row: Record<string, unknown> | undefined): number | null {
  const overall = record(row?.sleepScores)?.overall
  if (Array.isArray(overall)) return numberOf(overall[0])
  return numberOf(record(overall)?.value) ?? numberOf(row?.sleepScore)
}

function activityDay(when: string): string | undefined {
  return /^(\d{4}-\d{2}-\d{2})/.exec(when)?.[1]
}

function points(dates: string[], valueOf: (date: string) => number | null): DayPoint[] {
  return dates.map(date => ({ date, value: valueOf(date) }))
}

function activityRows(value: unknown): unknown[] {
  if (Array.isArray(value)) return value
  const rows = record(value)?.activities
  return Array.isArray(rows) ? rows : []
}

async function loadActivities(
  read: (label: string, built: BuiltRequest) => Promise<unknown>,
  from: string,
  today: string,
): Promise<{ rows: unknown[], known: boolean }> {
  const rows: unknown[] = []
  const seen = new Set<string>()
  const pageSize = 50
  for (let start = 0; start < pageSize * 3; start += pageSize) {
    const value = await read('活动', request('garmin_activities', { startDate: from, endDate: today, start, limit: pageSize }, today))
    if (value == null) return { rows, known: rows.length > 0 }
    const page = activityRows(value)
    let added = 0
    for (const row of page) {
      const id = record(row)?.activityId
      const key = typeof id === 'number' || typeof id === 'string' ? String(id) : ''
      if (key && seen.has(key)) continue
      if (key) seen.add(key)
      rows.push(row)
      added += 1
    }
    if (added === 0 || page.length < pageSize) break
  }
  return { rows, known: true }
}

function activityOf(value: unknown): ActivityView | undefined {
  const row = record(value)
  if (!row) return undefined
  const id = row.activityId
  const name = textOf(row.activityName) ?? '未命名活动'
  const typeRecord = record(row.activityType)
  const type = textOf(typeRecord?.typeKey) ?? textOf(row.activityType) ?? ''
  const when = textOf(row.startTimeLocal) ?? textOf(row.startTimeGMT) ?? ''
  if (typeof id !== 'number' && typeof id !== 'string') return undefined
  const runCadence = numberOf(row.averageRunningCadenceInStepsPerMinute)
  const bikeCadence = numberOf(row.averageBikingCadenceInRevPerMinute)
  return {
    id: String(id),
    name,
    type,
    when,
    location: textOf(row.locationName) ?? null,
    distanceMeters: numberOf(row.distance),
    durationSeconds: numberOf(row.duration),
    movingSeconds: numberOf(row.movingDuration),
    averageSpeed: numberOf(row.averageSpeed),
    calories: numberOf(row.calories),
    averageHeartRate: numberOf(row.averageHR),
    maxHeartRate: numberOf(row.maxHR),
    elevationGain: numberOf(row.elevationGain),
    averagePower: numberOf(row.avgPower),
    cadence: runCadence ?? bikeCadence,
    cadenceKind: runCadence != null ? 'run' : bikeCadence != null ? 'bike' : null,
    aerobicEffect: numberOf(row.aerobicTrainingEffect),
    bodyBattery: numberOf(row.differenceBodyBattery),
  }
}

export async function loadToday(client: Pick<GarminApi, 'getJson'>, today: string): Promise<TodayView> {
  const errors: string[] = []
  const read = async (label: string, built: BuiltRequest): Promise<unknown> => {
    try {
      return await client.getJson(built.path, built.query)
    } catch (error) {
      const message = error instanceof Error ? error.message : '读取失败'
      if (!errors.includes(`${label}：${message}`)) errors.push(`${label}：${message}`)
      return undefined
    }
  }

  const start = addDays(today, -(WINDOW - 1))
  const from = heatStart(today)
  const dates = Array.from({ length: WINDOW }, (_, index) => addDays(start, index))
  const heatDates = Array.from({ length: inclusiveDays(from, today) }, (_, index) => addDays(from, index))
  const [summaryValue, sleepValue, activityLoad] = await Promise.all([
    read('活跃度', request('garmin_daily_summaries', { startDate: from, endDate: today }, today)),
    read('睡眠', request('garmin_sleep_summaries', { startDate: start, endDate: today }, today)),
    loadActivities(read, from, today),
  ])
  const summaries = byDate(rowsOf(summaryValue))
  const sleeps = byDate(rowsOf(sleepValue))
  const summary = summaries.get(today)
  const sleep = sleeps.get(today)
  const parsed = activityLoad.rows
    .map(activityOf)
    .filter((item): item is ActivityView => Boolean(item))
  const activityCounts = new Map<string, number>()
  for (const item of parsed) {
    const day = activityDay(item.when)
    if (!day || day < from || day > today) continue
    activityCounts.set(day, (activityCounts.get(day) ?? 0) + 1)
  }
  const activities = parsed
    .filter(item => {
      const day = activityDay(item.when)
      return Boolean(day && day >= start && day <= today)
    })
    .sort((left, right) => right.when.localeCompare(left.when))
    .slice(0, 8)
  return {
    date: today,
    steps: at(summary, 'movement', 'steps') ?? numberOf(summary?.totalSteps),
    stepGoal: goalOf(summary),
    calories: at(summary, 'calories', 'burnedTotal') ?? numberOf(summary?.totalKilocalories),
    restingHeartRate: at(summary, 'heartRate', 'restingValue') ?? numberOf(summary?.restingHeartRate),
    minHeartRate: at(summary, 'heartRate', 'minValue'),
    maxHeartRate: at(summary, 'heartRate', 'maxValue'),
    stress: at(summary, 'stress', 'avgLevel') ?? numberOf(summary?.averageStressLevel),
    sleepSeconds: sleepSecondsOf(sleep),
    sleepScore: sleepScoreOf(sleep),
    bodyBattery: at(summary, 'bodyBattery', 'latestValue'),
    respiration: at(summary, 'respiration', 'avgValue'),
    pulseOx: at(summary, 'pulseOx', 'avgValue'),
    heat: heatDates.map((date): HeatDay => ({
      date,
      steps: at(summaries.get(date), 'movement', 'steps') ?? numberOf(summaries.get(date)?.totalSteps),
      calories: at(summaries.get(date), 'calories', 'burnedTotal') ?? numberOf(summaries.get(date)?.totalKilocalories),
      activities: activityLoad.known ? (activityCounts.get(date) ?? 0) : null,
    })),
    series: {
      steps: points(dates, date => at(summaries.get(date), 'movement', 'steps') ?? numberOf(summaries.get(date)?.totalSteps)),
      sleep: points(dates, date => sleepSecondsOf(sleeps.get(date))),
      restingHeartRate: points(dates, date => at(summaries.get(date), 'heartRate', 'restingValue') ?? numberOf(summaries.get(date)?.restingHeartRate)),
      stress: points(dates, date => at(summaries.get(date), 'stress', 'avgLevel') ?? numberOf(summaries.get(date)?.averageStressLevel)),
      bodyBattery: points(dates, date => at(summaries.get(date), 'bodyBattery', 'latestValue')),
      respiration: points(dates, date => at(summaries.get(date), 'respiration', 'avgValue')),
      pulseOx: points(dates, date => at(summaries.get(date), 'pulseOx', 'avgValue')),
    },
    activities,
    errors,
  }
}

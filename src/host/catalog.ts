import { assertIsoDate, resolveRange } from './dates.ts'

export interface ParameterSpec {
  type: 'string' | 'number'
  required?: boolean
  description: string
}

export interface BuiltRequest {
  path: string
  query?: Record<string, string>
  download?: boolean
  activityId?: string
}

export interface Endpoint {
  name: string
  description: string
  parameters: Record<string, ParameterSpec>
  build: (args: Record<string, unknown>, today: string) => BuiltRequest
}

const day = {
  date: { type: 'string', description: '日期 YYYY-MM-DD。不填则用账号时区的今天。' },
} satisfies Record<string, ParameterSpec>

const range = {
  startDate: { type: 'string', description: '开始日期 YYYY-MM-DD。和结束日期都不填时，取最近 7 天（含今天）。只填一边时，按单日查询。' },
  endDate: { type: 'string', description: '结束日期 YYYY-MM-DD，含当天。最多 92 天。' },
} satisfies Record<string, ParameterSpec>

const activityId = {
  activityId: { type: 'string', required: true, description: '活动 ID，正整数。可以先用 garmin_activities 查到。' },
} satisfies Record<string, ParameterSpec>

function queryOf(query: Record<string, string>): Record<string, string> | undefined {
  return Object.keys(query).length > 0 ? query : undefined
}

function dayRequest(path: string, queryName?: string): Endpoint['build'] {
  return (args, today) => {
    const date = assertIsoDate(optionalDate(args, 'date') ?? today, '日期')
    if (queryName) return { path, query: { [queryName]: date } }
    return { path: path.replace('{date}', date) }
  }
}

function rangeRequest(path: string, style: 'path' | 'query', extra?: (args: Record<string, unknown>, query: Record<string, string>) => void): Endpoint['build'] {
  return (args, today) => {
    const { start, end } = resolveRange(optionalDate(args, 'startDate'), optionalDate(args, 'endDate'), today, 92, 7)
    if (style === 'path') {
      const query: Record<string, string> = {}
      extra?.(args, query)
      return {
        path: path.replace('{start}', start).replace('{end}', end),
        query: queryOf(query),
      }
    }
    const query: Record<string, string> = { startDate: start, endDate: end }
    extra?.(args, query)
    return { path, query }
  }
}

function optionalDate(args: Record<string, unknown>, key: string): string | undefined {
  if (!(key in args) || args[key] == null || args[key] === '') return undefined
  if (typeof args[key] !== 'string') throw new Error(`${key} 要是 YYYY-MM-DD 字符串`)
  return args[key]
}

function optionalString(args: Record<string, unknown>, key: string, pattern: RegExp, label: string): string | undefined {
  if (!(key in args) || args[key] == null || args[key] === '') return undefined
  if (typeof args[key] !== 'string' || !pattern.test(args[key])) {
    throw new Error(`${label}只接受字母、数字、下划线和连字符`)
  }
  return args[key]
}

function optionalInt(args: Record<string, unknown>, key: string, min: number, max: number, fallback?: number): number | undefined {
  if (!(key in args) || args[key] == null || args[key] === '') return fallback
  const value = typeof args[key] === 'number' ? args[key] : Number(args[key])
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${key} 要是 ${min} 到 ${max} 的整数`)
  }
  return value
}

function activityRequest(path: string, download = false): Endpoint['build'] {
  return args => {
    const id = args.activityId
    if (typeof id !== 'string' || !/^[1-9]\d{0,19}$/.test(id)) throw new Error('活动 ID 要是正整数')
    return { path: path.replace('{id}', id), download, activityId: id }
  }
}

export const ENDPOINTS: Endpoint[] = [
  {
    name: 'garmin_profile_settings',
    description: '读取当前账号的个人资料设置，包括单位和时区。只读官方 Personal API。',
    parameters: {},
    build: () => ({ path: '/userprofile-service/userprofile/settings' }),
  },
  {
    name: 'garmin_heart_rate_zones',
    description: '读取当前账号的心率区间。只读官方 Personal API。',
    parameters: {},
    build: () => ({ path: '/biometric-service/heartRateZones/v2' }),
  },
  {
    name: 'garmin_activity_types',
    description: '读取活动类型和子类型键，供 garmin_activities 筛选。只读官方 Personal API。',
    parameters: {},
    build: () => ({ path: '/activity-service/activity/activityTypes/simple' }),
  },
  {
    name: 'garmin_daily_summaries',
    description: '读取当前账号每日汇总，包含步数、卡路里、呼吸等日摘要。没有单独的全天呼吸曲线。不填日期时取最近 7 天。',
    parameters: range,
    build: rangeRequest('/usersummary-service/v2/dailysummaries', 'query'),
  },
  {
    name: 'garmin_steps',
    description: '读取当前账号每日步数。不填日期时取最近 7 天。',
    parameters: range,
    build: rangeRequest('/usersummary-service/stats/steps/daily/{start}/{end}', 'path'),
  },
  {
    name: 'garmin_stress',
    description: '读取当前账号每日压力。不填日期时取最近 7 天。',
    parameters: range,
    build: rangeRequest('/usersummary-service/stats/stress/daily/{start}/{end}', 'path'),
  },
  {
    name: 'garmin_hydration',
    description: '读取当前账号每日饮水。不填日期时取最近 7 天。',
    parameters: range,
    build: rangeRequest('/usersummary-service/stats/hydration/daily/{start}/{end}', 'path'),
  },
  {
    name: 'garmin_sleep',
    description: '读取当前账号某一天的睡眠详情。日期不填则用账号时区的今天。',
    parameters: day,
    build: dayRequest('/sleep-service/sleep/dailySleep', 'date'),
  },
  {
    name: 'garmin_sleep_summaries',
    description: '读取当前账号一段日期内的睡眠摘要。不填日期时取最近 7 天。',
    parameters: range,
    build: rangeRequest('/sleep-service/sleep/dailySleepSummariesByDate', 'query'),
  },
  {
    name: 'garmin_heart_rate',
    description: '读取当前账号某一天的心率。曲线过长时只保留开头、结尾、条数以及最小最大心率。日期不填则用今天。',
    parameters: day,
    build: dayRequest('/wellness-service/wellness/dailyHeartRate', 'date'),
  },
  {
    name: 'garmin_hrv',
    description: '读取当前账号某一天的心率变异性（HRV）摘要和读数。日期不填则用今天。',
    parameters: day,
    build: dayRequest('/hrv-service/hrv/{date}'),
  },
  {
    name: 'garmin_hrv_summaries',
    description: '读取当前账号一段日期内的 HRV 日摘要。不填日期时取最近 7 天。',
    parameters: range,
    build: rangeRequest('/hrv-service/hrv/daily/{start}/{end}', 'path'),
  },
  {
    name: 'garmin_spo2',
    description: '读取当前账号某一天的血氧和适应数据。日期不填则用今天。',
    parameters: day,
    build: dayRequest('/wellness-service/wellness/daily/spo2acclimation/{date}'),
  },
  {
    name: 'garmin_body_battery',
    description: '读取当前账号一段日期内的身体电量。不填日期时取最近 7 天。chunks 可选，用来指定曲线分段。',
    parameters: {
      ...range,
      chunks: { type: 'number', description: '可选。身体电量曲线分段数，1 到 96 的整数。' },
    },
    build: rangeRequest('/wellness-service/wellness/bodyBattery/reports/daily', 'query', (args, query) => {
      const chunks = optionalInt(args, 'chunks', 1, 96)
      if (chunks != null) query.chunks = String(chunks)
    }),
  },
  {
    name: 'garmin_vo2_max',
    description: '读取当前账号一段日期内的最大摄氧量。sport 可选，例如 RUNNING。不填日期时取最近 7 天。',
    parameters: {
      ...range,
      sport: { type: 'string', description: '可选。运动类型键，字母、数字、下划线或连字符。' },
    },
    build: rangeRequest('/metrics-service/metrics/maxmet/daily/{start}/{end}', 'path', (args, query) => {
      const sport = optionalString(args, 'sport', /^[A-Za-z0-9_-]{1,32}$/, 'sport')
      if (sport) query.sport = sport
    }),
  },
  {
    name: 'garmin_fitness_age',
    description: '读取当前账号某一天的健身年龄。日期不填则用今天。',
    parameters: day,
    build: dayRequest('/fitnessage-service/fitnessage/v2/{date}'),
  },
  {
    name: 'garmin_weight',
    description: '读取当前账号一段日期内的体重记录（包含全部条目）。不填日期时取最近 7 天。',
    parameters: range,
    build: rangeRequest('/weight-service/weight/range/{start}/{end}', 'path', (_args, query) => {
      query.includeAll = 'true'
    }),
  },
  {
    name: 'garmin_weight_goals',
    description: '读取当前账号一段日期内生效的体重目标。不填日期时取最近 7 天。',
    parameters: range,
    build: rangeRequest('/goal-service/goal/user/effective/weightgoal/{start}/{end}', 'path'),
  },
  {
    name: 'garmin_food_logs',
    description: '读取当前账号某一天的饮食记录。日期不填则用今天。',
    parameters: day,
    build: dayRequest('/nutrition-service/food/logs/{date}'),
  },
  {
    name: 'garmin_wellness_activities',
    description: '读取当前账号一段日期内的日常活动摘要。不填日期时取最近 7 天。',
    parameters: range,
    build: rangeRequest('/wellnessactivity-service/activity/summary/range/{start}/{end}', 'path'),
  },
  {
    name: 'garmin_menstrual_summary',
    description: '读取当前账号某一天的生理周期摘要。日期不填则用今天。账号没有这项记录时会是空结果。',
    parameters: day,
    build: dayRequest('/periodichealth-service/menstrualcycle/summary/{date}'),
  },
  {
    name: 'garmin_menstrual_day',
    description: '读取当前账号某一天的生理周期日视图。date 是查看的日期，todayDate 默认账号时区的今天。',
    parameters: {
      date: day.date,
      todayDate: { type: 'string', description: '作为“今天”的日期 YYYY-MM-DD。不填则用账号时区的今天。' },
    },
    build: (args, today) => {
      const date = assertIsoDate(optionalDate(args, 'date') ?? today, '日期')
      const todayDate = assertIsoDate(optionalDate(args, 'todayDate') ?? today, 'todayDate')
      return {
        path: `/periodichealth-service/menstrualcycle/dayview/${date}`,
        query: { todayDate },
      }
    },
  },
  {
    name: 'garmin_activities',
    description: '搜索当前账号活动列表，默认最近的 10 条。可按日期、活动类型和子类型筛选。',
    parameters: {
      start: { type: 'number', description: '跳过的条数，默认 0，最大 10000。' },
      limit: { type: 'number', description: '返回条数，默认 10，最大 50。' },
      startDate: { type: 'string', description: '可选。开始日期 YYYY-MM-DD。' },
      endDate: { type: 'string', description: '可选。结束日期 YYYY-MM-DD。和开始日期一起最长 366 天。' },
      activityType: { type: 'string', description: '可选。活动类型键，先用 garmin_activity_types 查。' },
      activitySubType: { type: 'string', description: '可选。活动子类型键。' },
    },
    build: (args, today) => {
      const start = optionalInt(args, 'start', 0, 10_000, 0)!
      const limit = optionalInt(args, 'limit', 1, 50, 10)!
      const query: Record<string, string> = { start: String(start), limit: String(limit) }
      const startDate = optionalDate(args, 'startDate')
      const endDate = optionalDate(args, 'endDate')
      if (startDate || endDate) {
        const resolved = resolveRange(startDate, endDate, today, 366, 1)
        query.startDate = resolved.start
        query.endDate = resolved.end
      }
      const activityType = optionalString(args, 'activityType', /^[A-Za-z0-9_-]{1,64}$/, 'activityType')
      const activitySubType = optionalString(args, 'activitySubType', /^[A-Za-z0-9_-]{1,64}$/, 'activitySubType')
      if (activityType) query.activityType = activityType
      if (activitySubType) query.activitySubType = activitySubType
      return { path: '/activitylist-service/activities/search/activities', query }
    },
  },
  {
    name: 'garmin_activity',
    description: '读取当前账号某一次活动的详情。',
    parameters: activityId,
    build: activityRequest('/activity-service/activity/{id}'),
  },
  {
    name: 'garmin_activity_workouts',
    description: '读取当前账号某一次活动关联的训练课。',
    parameters: activityId,
    build: activityRequest('/activity-service/activity/{id}/workouts'),
  },
  {
    name: 'garmin_activity_file',
    description: '把当前账号某一次活动的原始文件下载到本机 garmin-activities 目录，返回路径和字节数。文件内容不进入对话。',
    parameters: activityId,
    build: activityRequest('/download-service/files/activity/{id}', true),
  },
]

export function argsOf(value: unknown): Record<string, unknown> {
  if (value == null) return {}
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error('参数要是对象')
  return value as Record<string, unknown>
}

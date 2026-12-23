const TYPES: Record<string, string> = {
  running: '跑步',
  trail_running: '越野跑',
  treadmill_running: '跑步机',
  cycling: '骑行',
  indoor_cycling: '室内骑行',
  swimming: '游泳',
  lap_swimming: '泳池游泳',
  open_water_swimming: '公开水域',
  walking: '步行',
  hiking: '徒步',
  strength_training: '力量',
  yoga: '瑜伽',
}

export function activityTypeLabel(typeKey: string): string {
  return TYPES[typeKey] ?? typeKey
}

export function formatCount(value: number | null): string {
  if (value == null) return '—'
  return Math.round(value).toLocaleString('zh-CN')
}

export function formatHours(seconds: number | null): string {
  if (seconds == null) return '—'
  const total = Math.max(0, Math.round(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  if (hours <= 0) return `${minutes} 分钟`
  return `${hours} 小时 ${minutes} 分`
}

export function formatHrvStatus(status: string | null | undefined): string | undefined {
  if (!status) return undefined
  if (status === 'BALANCED') return '平衡'
  if (status === 'UNBALANCED') return '不平衡'
  if (status === 'LOW') return '偏低'
  if (status === 'POOR') return '很差'
  return undefined
}

export function formatSpan(seconds: number | null): string {
  if (seconds == null) return '—'
  const total = Math.max(0, Math.round(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  if (hours <= 0) return `${minutes}分`
  if (minutes === 0) return `${hours}时`
  return `${hours}时${minutes}分`
}

export function formatClock(stamp: number | null): string | null {
  if (stamp == null || !Number.isFinite(stamp)) return null
  const date = new Date(stamp)
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString().slice(11, 16)
}

export function averageOf(values: Array<number | null>): number | null {
  const nums = values.filter((value): value is number => value != null)
  if (nums.length === 0) return null
  return nums.reduce((sum, value) => sum + value, 0) / nums.length
}

const SPEED_TYPES = new Set([
  'cycling',
  'indoor_cycling',
  'road_biking',
  'mountain_biking',
  'gravel_cycling',
  'virtual_ride',
  'e_bike_mountain',
  'e_bike_fitness',
])

export function usesSpeed(typeKey: string): boolean {
  return SPEED_TYPES.has(typeKey)
}

export function formatPace(metersPerSecond: number | null): string {
  if (metersPerSecond == null || metersPerSecond <= 0) return '—'
  const seconds = Math.round(1000 / metersPerSecond)
  const minutes = Math.floor(seconds / 60)
  const remain = seconds % 60
  return `${minutes}'${String(remain).padStart(2, '0')}"`
}

export function formatSpeed(metersPerSecond: number | null): string {
  if (metersPerSecond == null || metersPerSecond <= 0) return '—'
  return `${(metersPerSecond * 3.6).toFixed(1)} 公里/时`
}

export function formatMeters(meters: number | null): string {
  if (meters == null) return '—'
  return `${Math.round(meters).toLocaleString('zh-CN')} 米`
}

export function formatSigned(value: number | null): string {
  if (value == null) return '—'
  const rounded = Math.round(value)
  if (rounded === 0) return '0'
  const sign = rounded > 0 ? '+' : '−'
  return `${sign}${Math.abs(rounded).toLocaleString('zh-CN')}`
}

export function formatDistance(meters: number | null): string {
  if (meters == null) return '—'
  const km = meters / 1000
  const digits = km >= 10 ? 1 : 2
  return `${km.toFixed(digits)} 公里`
}

export function formatWhen(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(value)
  if (!match) return value
  return `${Number(match[2])}月${Number(match[3])}日 ${match[4]}:${match[5]}`
}

export function formatMaybeDecimal(value: number | null): string {
  if (value == null) return '—'
  return Number.isInteger(value) ? formatCount(value) : value.toFixed(1)
}

export function formatDelta(current: number | null, previous: number | null): string | undefined {
  if (current == null || previous == null) return undefined
  const diff = Math.round(current - previous)
  if (diff === 0) return '与昨日持平'
  const sign = diff > 0 ? '+' : '−'
  return `较昨日 ${sign}${Math.abs(diff).toLocaleString('zh-CN')}`
}

export function formatSleepDelta(current: number | null, previous: number | null): string | undefined {
  if (current == null || previous == null) return undefined
  const minutes = Math.round((current - previous) / 60)
  if (minutes === 0) return '与昨日持平'
  const sign = minutes > 0 ? '+' : '−'
  return `较昨日 ${sign}${Math.abs(minutes)} 分钟`
}

export function formatSaved(iso: string | undefined, timeZone = 'Asia/Shanghai'): string | undefined {
  if (!iso) return undefined
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return undefined
  return date.toLocaleString('zh-CN', {
    timeZone,
    hour12: false,
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatExpiry(iso: string | undefined, timeZone = 'Asia/Shanghai'): string | undefined {
  if (!iso) return undefined
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return undefined
  return date.toLocaleString('zh-CN', { timeZone, hour12: false })
}

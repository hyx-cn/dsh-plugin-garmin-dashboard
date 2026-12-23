const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

export function assertIsoDate(value: string, label: string): string {
  const match = ISO_DATE.exec(value)
  if (!match) throw new Error(`${label}要写成 YYYY-MM-DD`)
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const utc = new Date(Date.UTC(year, month - 1, day))
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) {
    throw new Error(`${label}不是有效日期：${value}`)
  }
  return value
}

export function calendarDate(now = new Date(), timeZone = 'Asia/Shanghai'): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function shanghaiDate(now = new Date()): string {
  return calendarDate(now, 'Asia/Shanghai')
}

export function addDays(iso: string, days: number): string {
  const [year, month, day] = assertIsoDate(iso, '日期').split('-').map(Number)
  const utc = new Date(Date.UTC(year!, month! - 1, day!))
  utc.setUTCDate(utc.getUTCDate() + days)
  return utc.toISOString().slice(0, 10)
}

export const HEAT_WEEKS = 13

export function weekday(iso: string): number {
  const [year, month, day] = assertIsoDate(iso, '日期').split('-').map(Number)
  return new Date(Date.UTC(year!, month! - 1, day!)).getUTCDay()
}

export function heatStart(today: string): string {
  const sunday = addDays(today, -weekday(today))
  return addDays(sunday, -7 * (HEAT_WEEKS - 1))
}

export function inclusiveDays(start: string, end: string): number {
  const startMs = Date.parse(`${assertIsoDate(start, '开始日期')}T00:00:00Z`)
  const endMs = Date.parse(`${assertIsoDate(end, '结束日期')}T00:00:00Z`)
  return Math.round((endMs - startMs) / 86_400_000) + 1
}

export function resolveRange(
  start: string | undefined,
  end: string | undefined,
  today: string,
  maxDays: number,
  defaultDays: number,
): { start: string, end: string } {
  let from = start
  let to = end
  if (!from && !to) {
    to = today
    from = addDays(today, -(defaultDays - 1))
  } else if (from && !to) {
    to = from
  } else if (!from && to) {
    from = to
  }
  from = assertIsoDate(from!, '开始日期')
  to = assertIsoDate(to!, '结束日期')
  const span = inclusiveDays(from, to)
  if (span < 1) throw new Error(`开始日期 ${from} 晚于结束日期 ${to}`)
  if (span > maxDays) throw new Error(`日期范围最多 ${maxDays} 天，这次是 ${span} 天`)
  return { start: from, end: to }
}

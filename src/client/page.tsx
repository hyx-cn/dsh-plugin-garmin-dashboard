import { useEffect, useState } from 'react'
import { Heatmap } from './heat.tsx'
import { GARMIN_KEY_CHANGED } from './key-card.tsx'
import { activityTypeLabel, formatCount, formatDelta, formatDistance, formatExpiry, formatHours, formatMaybeDecimal, formatMeters, formatPace, formatSaved, formatSigned, formatSleepDelta, formatSpeed, formatWhen, usesSpeed } from '../shared/format.ts'
import { hasDashboardContent, type ActivityView, type CacheMiss, type DayPoint, type StatusView, type TodayView } from '../shared/view.ts'

interface RpcFailure {
  ok: false
  error?: { message?: string }
}

interface RpcSuccess {
  ok: true
  value: StatusView | TodayView | CacheMiss
}

export interface Call {
  (endpoint: string, payload: unknown): Promise<RpcSuccess | RpcFailure>
}

function isStatus(value: StatusView | TodayView | CacheMiss): value is StatusView {
  return 'configured' in value
}

function isToday(value: StatusView | TodayView | CacheMiss): value is TodayView {
  return 'date' in value && 'series' in value
}

export function GarminPage({ call }: { call: Call }) {
  const [status, setStatus] = useState<StatusView | undefined>()
  const [today, setToday] = useState<TodayView | undefined>()
  const [error, setError] = useState<string | undefined>()
  const [refreshing, setRefreshing] = useState(false)

  const loadLive = async () => {
    const dashboard = await call('today', {})
    if (!dashboard.ok) {
      setError(dashboard.error?.message || '更新失败，仍显示上次的数据')
      return
    }
    if (!isToday(dashboard.value)) return
    const live = dashboard.value
    setToday(current => hasDashboardContent(live) || !current ? live : current)
    if (!hasDashboardContent(live)) setError(live.errors[0] || '更新失败，仍显示上次的数据')
  }

  const open = async () => {
    setRefreshing(true)
    setError(undefined)
    try {
      const cached = await call('cached', {})
      if (cached.ok && isToday(cached.value)) setToday(cached.value)
      const result = await call('status', {})
      if (!result.ok) {
        setError(result.error?.message || '请求失败')
        return
      }
      if (!isStatus(result.value)) return
      setStatus(result.value)
      if (!result.value.configured) {
        setToday(undefined)
        return
      }
      if (result.value.token !== 'ok') return
      await loadLive()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '请求失败')
    } finally {
      setRefreshing(false)
    }
  }

  const refresh = async () => {
    setRefreshing(true)
    setError(undefined)
    try {
      await loadLive()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '请求失败')
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void open()
    const onChange = () => { void open() }
    window.addEventListener(GARMIN_KEY_CHANGED, onChange)
    return () => window.removeEventListener(GARMIN_KEY_CHANGED, onChange)
  }, [])

  const connected = status?.token === 'ok'
  const stateLabel = !status ? '正在检查' : !status.configured ? '未配置' : connected ? '已连接' : '连接失败'

  return (
    <div className="garm-page">
      <div className="garm-wrap">
        <header className="garm-head">
          <div>
            <h1>佳明仪表盘</h1>
            <p>中国区 Personal API，只读你自己的手表数据。</p>
          </div>
        </header>

        <section className="garm-board" aria-label="今天">
          <div className="garm-section-head">
            <h2>
              {today ? `今天 · ${today.date}` : '今天'}
              {today && <span className="garm-chip">近 7 天</span>}
              {refreshing && today && <span className="garm-chip">正在更新</span>}
              {!refreshing && formatSaved(today?.savedAt) && <span className="garm-chip">更新于 {formatSaved(today?.savedAt)}</span>}
            </h2>
            <div className="garm-inline">
              <span className={connected ? 'garm-dot garm-dot-ok' : status?.token === 'failed' ? 'garm-dot garm-dot-bad' : 'garm-dot'} />
              <span className="garm-inline-label">{stateLabel}</span>
              {connected && statusLine(status) && <span className="garm-note">{statusLine(status)}</span>}
              <button type="button" className="garm-quiet" disabled={refreshing} onClick={() => void (connected ? refresh() : open())}>
                {connected ? '刷新' : '检查连接'}
              </button>
            </div>
          </div>
          {status?.warning && <p className="garm-error">{status.warning}</p>}
          {status?.token === 'failed' && status.message && <p className="garm-error">{status.message}</p>}
          {error && <p className="garm-error">{error}</p>}
          {status && !connected && !today && (
            <p className="garm-empty">
              {status.token === 'failed'
                ? '连接失败。打开插件页里的「佳明仪表盘」，说明下面可以换一把 Key。'
                : 'Personal API Key 在插件页的「佳明仪表盘」里，说明文字下面填写。'}
            </p>
          )}
          {today && (
            <>
              {today.errors.map(item => <p key={item} className="garm-error">{item}</p>)}
              <div className={(today.heat?.length ?? 0) > 0 ? 'garm-overview' : undefined}>
                <div className={(today.heat?.length ?? 0) > 0 ? 'garm-metrics garm-metrics-main' : 'garm-metrics'}>
                  <Metric tone="steps" label="步数" value={formatCount(today.steps)} detail={stepDetail(today)} delta={formatDelta(today.steps, previous(today.series.steps))} points={today.series.steps} />
                  <Metric tone="sleep" label="睡眠" value={formatHours(today.sleepSeconds)} detail={today.sleepScore == null ? undefined : `评分 ${formatCount(today.sleepScore)}`} delta={formatSleepDelta(today.sleepSeconds, previous(today.series.sleep))} points={today.series.sleep} />
                  <Metric tone="heart" label="静息心率" value={formatCount(today.restingHeartRate)} detail={heartDetail(today)} delta={formatDelta(today.restingHeartRate, previous(today.series.restingHeartRate))} points={today.series.restingHeartRate} />
                  <Metric tone="stress" label="压力" value={formatCount(today.stress)} delta={formatDelta(today.stress, previous(today.series.stress))} points={today.series.stress} />
                </div>
                {(today.heat?.length ?? 0) > 0 && <Heatmap days={today.heat} today={today.date} />}
              </div>
              <div className="garm-metrics garm-metrics-rest">
                <Metric tone="battery" label="身体电量" value={formatCount(today.bodyBattery)} delta={formatDelta(today.bodyBattery, previous(today.series.bodyBattery))} points={today.series.bodyBattery} />
                <Metric tone="oxygen" label="血氧" value={today.pulseOx == null ? '—' : `${formatMaybeDecimal(today.pulseOx)}%`} delta={formatDelta(today.pulseOx, previous(today.series.pulseOx))} points={today.series.pulseOx} />
                <Metric tone="breath" label="呼吸" value={formatMaybeDecimal(today.respiration)} detail={today.respiration == null ? undefined : '次/分'} delta={formatDelta(today.respiration, previous(today.series.respiration))} points={today.series.respiration} />
              </div>
              <h3>近 7 天活动</h3>
              {today.activities.length === 0 && <p className="garm-empty">这 7 天没有活动</p>}
              {today.activities.length > 0 && (
                <ul className="garm-activities">
                  {today.activities.map(activity => <ActivityCard key={activity.id} activity={activity} />)}
                </ul>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  )
}

function activityStats(activity: ActivityView): Array<{ label: string, value: string }> {
  const stats: Array<{ label: string, value: string }> = []
  if (activity.distanceMeters != null && activity.distanceMeters > 0) stats.push({ label: '距离', value: formatDistance(activity.distanceMeters) })
  if (activity.durationSeconds != null) stats.push({ label: '用时', value: formatHours(activity.durationSeconds) })
  if (activity.movingSeconds != null && activity.durationSeconds != null && activity.durationSeconds - activity.movingSeconds >= 120) {
    stats.push({ label: '移动', value: formatHours(activity.movingSeconds) })
  }
  if (activity.averageSpeed != null && activity.averageSpeed > 0 && (activity.distanceMeters ?? 0) > 0) {
    stats.push(usesSpeed(activity.type)
      ? { label: '速度', value: formatSpeed(activity.averageSpeed) }
      : { label: '配速', value: formatPace(activity.averageSpeed) })
  }
  if (activity.averageHeartRate != null) {
    const heart = activity.maxHeartRate != null ? `${formatCount(activity.averageHeartRate)}–${formatCount(activity.maxHeartRate)}` : formatCount(activity.averageHeartRate)
    stats.push({ label: '心率', value: heart })
  }
  if (activity.calories != null && activity.calories > 0) stats.push({ label: '消耗', value: `${formatCount(activity.calories)} 千卡` })
  if (activity.elevationGain != null && activity.elevationGain >= 1) stats.push({ label: '爬升', value: formatMeters(activity.elevationGain) })
  if (activity.averagePower != null && activity.averagePower > 0) stats.push({ label: '功率', value: `${formatCount(activity.averagePower)} 瓦` })
  if (activity.cadence != null && activity.cadence > 0) {
    stats.push({ label: activity.cadenceKind === 'bike' ? '踏频' : '步频', value: formatCount(activity.cadence) })
  }
  if (activity.aerobicEffect != null && activity.aerobicEffect > 0) stats.push({ label: '有氧', value: formatMaybeDecimal(activity.aerobicEffect) })
  if (activity.bodyBattery != null && activity.bodyBattery !== 0) stats.push({ label: '电量', value: formatSigned(activity.bodyBattery) })
  return stats
}

function ActivityCard({ activity }: { activity: ActivityView }) {
  const type = activityTypeLabel(activity.type)
  const place = activity.location && activity.location !== activity.name ? activity.location : undefined
  return (
    <li className="garm-activity">
      <div className="garm-activity-top">
        <div className="garm-activity-title">
          <span className="garm-activity-name">{activity.name}</span>
          {type && <span className="garm-chip">{type}</span>}
        </div>
        <span className="garm-note">{formatWhen(activity.when)}</span>
      </div>
      {place && <p className="garm-note">{place}</p>}
      <div className="garm-activity-stats">
        {activityStats(activity).map(stat => (
          <div key={stat.label} className="garm-activity-stat">
            <span>{stat.label}</span>
            <strong>{stat.value}</strong>
          </div>
        ))}
      </div>
    </li>
  )
}

function previous(points: DayPoint[]): number | null {
  return points.length >= 2 ? points[points.length - 2]!.value : null
}

function stepDetail(today: TodayView): string | undefined {
  const parts: string[] = []
  if (today.calories != null) parts.push(`${formatCount(today.calories)} 千卡`)
  if (today.stepGoal != null) parts.push(`目标 ${formatCount(today.stepGoal)}`)
  return parts.length > 0 ? parts.join(' · ') : undefined
}

function heartDetail(today: TodayView): string {
  if (today.minHeartRate == null || today.maxHeartRate == null) return '次/分'
  return `${formatCount(today.minHeartRate)}–${formatCount(today.maxHeartRate)} 次/分`
}

function barHeight(value: number | null, points: DayPoint[]): number {
  if (value == null || value <= 0) return 0
  const values = points.map(point => point.value).filter((item): item is number => item != null && item > 0)
  if (values.length === 0) return 0
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min
  const tight = max > 0 && span / max < 0.25
  if (!tight) return Math.max(8, (value / max) * 100)
  const ratio = span === 0 ? 1 : (value - min) / span
  return 28 + ratio * 72
}

function formatBarValue(tone: string, value: number): string {
  if (tone === 'sleep') return formatHours(value)
  if (tone === 'oxygen') return `${formatMaybeDecimal(value)}%`
  if (tone === 'breath') return `${formatMaybeDecimal(value)} 次/分`
  if (tone === 'heart') return `${formatCount(value)} 次/分`
  return formatCount(value)
}

function barTip(tone: string, point: DayPoint): string {
  if (point.value == null) return '没有数据'
  return formatBarValue(tone, point.value)
}

function Metric({ tone, label, value, detail, delta, points }: {
  tone: string
  label: string
  value: string
  detail?: string
  delta?: string
  points: DayPoint[]
}) {
  const latest = points.at(-1)?.date
  return (
    <div className={`garm-metric garm-tone-${tone}`}>
      <div className="garm-metric-top">
        <span>{label}</span>
        {delta && <em className="garm-delta">{delta}</em>}
      </div>
      <strong>{value}</strong>
      {detail && <em className="garm-detail">{detail}</em>}
      <div className="garm-bars">
        {points.map(point => {
          const height = barHeight(point.value, points)
          const day = Number(point.date.slice(8))
          const current = point.date === latest
          const tip = barTip(tone, point)
          return (
            <div key={point.date} className="garm-bar-col" title={tip}>
              <span className="garm-bar-tip">{tip}</span>
              <div className="garm-bar-track">
                <div className={current ? 'garm-bar garm-bar-today' : 'garm-bar'} style={{ height: `${height}%` }} />
              </div>
              <span className={current ? 'garm-bar-day garm-bar-day-today' : 'garm-bar-day'}>{Number.isFinite(day) ? day : ''}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function statusLine(status: StatusView | undefined): string {
  if (!status?.configured) return ''
  const expiry = formatExpiry(status.expiresAt)
  const source = status.keySource === 'env' ? '环境变量' : '本机文件'
  return expiry ? `${source} · 令牌有效至 ${expiry}` : source
}

export function WatchIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <rect x="4.2" y="3" width="7.6" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M8 6.1V8.3l1.7 1" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6.3 3V1.7M9.7 3V1.7M6.3 13v1.3M9.7 13v1.3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

export function ensureGarminStyle(): void {
  let style = document.getElementById('dsh-garmin-style')
  if (!style) {
    style = document.createElement('style')
    style.id = 'dsh-garmin-style'
    document.head.appendChild(style)
  }
  style.textContent = STYLE
}

const STYLE = `
.garm-page {
  box-sizing: border-box;
  height: 100%;
  min-height: 0;
  overflow: auto;
  color: var(--dsw-alias-label-primary, #1c1c1e);
  background: transparent;
  font-family: var(--dsw-font-family, "PingFang SC", "Segoe UI", sans-serif);
  font-size: var(--dsh-content-font-size, 14px);
  font-weight: 400;
  line-height: 22px;
  font-synthesis: none;
  container: garmin / inline-size;
}
.garm-page button, .garm-page input { font-family: inherit; font-size: inherit; font-weight: inherit; line-height: inherit; }
.garm-wrap { box-sizing: border-box; max-width: 880px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; padding: 28px 24px 40px; }
.garm-head h1, .garm-section-head h2, .garm-board h3 { margin: 0; font-weight: 600; }
.garm-head h1 { font-size: 20px; line-height: 28px; }
.garm-head p, .garm-note, .garm-status-copy span, .garm-metric-top span, .garm-detail, .garm-activity-name + span {
  color: var(--dsw-alias-label-secondary, #5c5c66);
}
.garm-head p, .garm-note, .garm-error { margin: 0; font-size: 13px; line-height: 20px; }
.garm-board { display: flex; flex-direction: column; gap: 12px; }
.garm-status, .garm-section-head, .garm-actions, .garm-inline { display: flex; align-items: center; gap: 8px; }
.garm-inline { min-width: 0; flex-wrap: wrap; justify-content: flex-end; }
.garm-inline-label { font-size: 13px; font-weight: 500; color: var(--dsw-alias-label-secondary, #5c5c66); }
.garm-status { justify-content: space-between; }
.garm-status-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.garm-status-copy strong { font-weight: 600; }
.garm-dot { flex: none; width: 8px; height: 8px; border-radius: 99px; background: var(--dsw-alias-label-tertiary, #8a8a94); }
.garm-dot-ok { background: var(--dsw-alias-state-success-primary, #16803c); }
.garm-dot-bad { background: var(--dsw-alias-state-error-primary, #c2410c); }
.garm-page button, .garm-actions a {
  height: 32px;
  padding: 0 12px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12));
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-2, rgba(0, 0, 0, 0.04));
  color: var(--dsw-alias-label-secondary, #5c5c66);
  text-decoration: none;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
}
.garm-page button[type="submit"] {
  border-color: transparent;
  background: var(--dsw-alias-brand-primary, #4d6bfe);
  color: #fff;
}
.garm-page button:hover, .garm-actions a:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.05)); }
.garm-page button[type="submit"]:hover { background: var(--dsw-alias-brand-primary, #4d6bfe); filter: brightness(1.05); }
.garm-quiet, .garm-actions a { background: transparent; border-color: transparent; }
.garm-page button:disabled { color: var(--dsw-alias-label-tertiary, #8a8a94); cursor: default; opacity: 0.55; }
.garm-error { color: var(--dsw-alias-state-error-primary, #c2410c); }
.garm-section-head { justify-content: space-between; flex-wrap: wrap; }
.garm-section-head h2 { min-width: 0; }
.garm-section-head h2, .garm-board h3 { font-size: 14px; line-height: 22px; }
body:not([data-ds-dark-theme]) .garm-section-head,
.preview:not(.preview-dark) .garm-section-head {
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12));
  padding-bottom: 8px;
}
.garm-chip { margin-left: 8px; font-size: 12px; font-weight: 400; color: var(--dsw-alias-label-tertiary, #8a8a94); }
.garm-metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.garm-overview {
  display: grid;
  grid-template-columns: minmax(0, 1fr) max-content;
  gap: 8px;
  align-items: start;
}
.garm-overview > .garm-heat-card {
  align-self: stretch;
  display: flex;
  flex-direction: column;
}
.garm-overview .garm-heat { flex: none; align-items: flex-start; }
.garm-overview .garm-heat-cols { flex: none; height: auto; }
.garm-overview .garm-heat-col { justify-content: flex-start; align-items: center; gap: 3px; }
.garm-metrics-main { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.garm-metrics-rest { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.garm-metric {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12));
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1, #fff);
}
.garm-metric:hover { z-index: 2; }
body:not([data-ds-dark-theme]) .garm-metric,
.preview:not(.preview-dark) .garm-metric { box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04); }
.garm-metric-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.garm-metric-top span { min-width: 0; font-size: 12px; line-height: 18px; }
.garm-metric strong { font-size: 22px; font-weight: 600; line-height: 28px; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
.garm-detail, .garm-delta { font-style: normal; font-size: 12px; line-height: 18px; }
.garm-delta { flex: none; font-size: 11px; color: var(--dsw-alias-label-tertiary, #8a8a94); font-variant-numeric: tabular-nums; }
.garm-bars { display: flex; align-items: flex-end; gap: 3px; margin-top: 8px; }
.garm-metrics-rest .garm-bar-track { height: 28px; }
.garm-bar-col { position: relative; flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 4px; cursor: default; }
.garm-bar-tip {
  position: absolute;
  z-index: 1;
  left: 50%;
  bottom: calc(100% + 4px);
  transform: translateX(-50%);
  padding: 2px 6px;
  border-radius: 6px;
  background: #1c1c1e;
  color: #fff;
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
}
.garm-bar-col:hover .garm-bar-tip { opacity: 1; }
body[data-ds-dark-theme] .garm-bar-tip,
.preview-dark .garm-bar-tip { background: #f2f2f7; color: #1c1c1e; }
.garm-bar-track { width: 100%; height: 40px; display: flex; align-items: flex-end; justify-content: center; }
.garm-bar { width: 10px; border-radius: 3px 3px 0 0; background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 55%, transparent); }
.garm-bar-today { background: var(--dsw-alias-brand-primary, #4d6bfe); }
.garm-tone-steps .garm-bar { background: color-mix(in srgb, var(--color-blue-500, #3b82f6) 72%, transparent); }
.garm-tone-steps .garm-bar-today { background: var(--color-blue-500, #3b82f6); }
.garm-tone-sleep .garm-bar { background: color-mix(in srgb, var(--color-indigo-500, #6366f1) 72%, transparent); }
.garm-tone-sleep .garm-bar-today { background: var(--color-indigo-500, #6366f1); }
.garm-tone-heart .garm-bar { background: color-mix(in srgb, var(--color-rose-500, #f43f5e) 72%, transparent); }
.garm-tone-heart .garm-bar-today { background: var(--color-rose-500, #f43f5e); }
.garm-tone-stress .garm-bar { background: color-mix(in srgb, var(--color-amber-500, #f59e0b) 72%, transparent); }
.garm-tone-stress .garm-bar-today { background: var(--color-amber-500, #f59e0b); }
.garm-tone-battery .garm-bar { background: color-mix(in srgb, var(--color-green-500, #22c55e) 72%, transparent); }
.garm-tone-battery .garm-bar-today { background: var(--color-green-500, #22c55e); }
.garm-tone-oxygen .garm-bar { background: color-mix(in srgb, var(--color-teal-500, #14b8a6) 72%, transparent); }
.garm-tone-oxygen .garm-bar-today { background: var(--color-teal-500, #14b8a6); }
.garm-tone-breath .garm-bar { background: color-mix(in srgb, var(--color-cyan-500, #06b6d4) 72%, transparent); }
.garm-tone-breath .garm-bar-today { background: var(--color-cyan-500, #06b6d4); }
.garm-bar-day { font-size: 10px; line-height: 12px; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-tertiary, #8a8a94); }
.garm-bar-day-today { color: var(--dsw-alias-label-primary, #1c1c1e); font-weight: 600; }
.garm-empty { margin: 0; padding: 18px 8px; text-align: center; color: var(--dsw-alias-label-secondary, #5c5c66); font-size: 13px; }
.garm-activities { list-style: none; display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; }
.garm-activity {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 12px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.08));
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-2, rgba(0, 0, 0, 0.03));
}
.garm-activity-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.garm-activity-title { display: flex; align-items: center; gap: 8px; min-width: 0; }
.garm-activity-name { font-weight: 600; }
.garm-activity-title .garm-chip { margin-left: 0; }
.garm-activity-stats { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-top: 6px; }
.garm-activity-stat { display: flex; flex-direction: column; min-width: 72px; }
.garm-activity-stat span { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary, #8a8a94); }
.garm-activity-stat strong { font-size: 14px; font-weight: 600; line-height: 20px; font-variant-numeric: tabular-nums; }
.garm-heat-card {
  align-self: flex-start;
  box-sizing: border-box;
  max-width: 100%;
  padding: 14px 16px 12px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12));
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1, #fff);
}
body:not([data-ds-dark-theme]) .garm-heat-card,
.preview:not(.preview-dark) .garm-heat-card { box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04); }
.garm-heat-head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-rows: auto 18px;
  align-items: center;
  column-gap: 8px;
  row-gap: 4px;
  margin-bottom: 8px;
}
.garm-heat-title { grid-column: 1; grid-row: 1; display: inline-flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 600; white-space: nowrap; }
.garm-heat-switch { grid-column: 2; grid-row: 1; margin-left: 0; }
.garm-heat-sub { grid-column: 1 / -1; grid-row: 2; }
.garm-heat-title svg { color: var(--dsw-alias-label-secondary, #5c5c66); }
.garm-heat-sub {
  height: 18px;
  min-height: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary, #5c5c66);
  font-size: 12px;
  font-weight: 400;
  line-height: 18px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.garm-heat-switch { display: flex; gap: 2px; margin-left: auto; padding: 1px; border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12)); border-radius: 6px; background: var(--dsw-alias-bg-layer-2, rgba(0, 0, 0, 0.04)); }
.garm-page .garm-heat-btn {
  height: auto;
  min-height: 24px;
  padding: 3px 8px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #5c5c66);
  font-size: 11px;
  line-height: 16px;
}
.garm-page .garm-heat-btn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.05)); color: var(--dsw-alias-label-primary, #1c1c1e); }
.garm-page .garm-heat-on, .garm-page .garm-heat-on:hover { background: var(--dsw-alias-label-primary, #1c1c1e); color: var(--dsw-alias-bg-layer-1, #fff); }
.garm-heat { display: flex; justify-content: center; }
.garm-heat-cols { display: flex; gap: 3px; }
.garm-heat-col { position: relative; display: flex; flex-direction: column; gap: 3px; padding-top: 18px; }
.garm-heat-mon { position: absolute; top: 0; left: 0; color: var(--dsw-alias-label-secondary, #5c5c66); font-size: 10px; line-height: 18px; white-space: nowrap; }
.garm-page button.garm-heat-cell, .garm-page .garm-heat-future, .garm-heat-legend .garm-heat-cell {
  --garm-heat-size: 20px;
  box-sizing: border-box;
  display: block;
  width: var(--garm-heat-size);
  height: var(--garm-heat-size);
  margin: 0;
  padding: 0;
  border: 0;
  outline: none;
  border-radius: 20%;
  background: var(--dsw-alias-bg-layer-2, #ececee);
}
.garm-page button.garm-heat-cell, .garm-page .garm-heat-future {
  min-width: var(--garm-heat-size);
  max-width: var(--garm-heat-size);
  min-height: var(--garm-heat-size);
  max-height: var(--garm-heat-size);
  flex: 0 0 var(--garm-heat-size);
  align-self: center;
}
.garm-page button.garm-heat-cell:hover,
.garm-page button.garm-heat-cell:focus,
.garm-page button.garm-heat-cell:focus-visible,
.garm-page button.garm-heat-cell:active {
  width: var(--garm-heat-size);
  height: var(--garm-heat-size);
  min-width: var(--garm-heat-size);
  max-width: var(--garm-heat-size);
  min-height: var(--garm-heat-size);
  max-height: var(--garm-heat-size);
  margin: 0;
  padding: 0;
  border: 0;
  outline: none;
}
.garm-page button.garm-heat-0, .garm-page button.garm-heat-0:hover, .garm-heat-legend .garm-heat-0 { background: color-mix(in srgb, var(--dsw-alias-label-secondary, #8a8a94) 16%, transparent); }
.garm-page button.garm-heat-1, .garm-page button.garm-heat-1:hover, .garm-heat-legend .garm-heat-1 { background: color-mix(in srgb, var(--color-blue-500, #3b82f6) 28%, transparent); }
.garm-page button.garm-heat-2, .garm-page button.garm-heat-2:hover, .garm-heat-legend .garm-heat-2 { background: color-mix(in srgb, var(--color-blue-500, #3b82f6) 50%, transparent); }
.garm-page button.garm-heat-3, .garm-page button.garm-heat-3:hover, .garm-heat-legend .garm-heat-3 { background: color-mix(in srgb, var(--color-blue-500, #3b82f6) 72%, transparent); }
.garm-page button.garm-heat-4, .garm-page button.garm-heat-4:hover, .garm-heat-legend .garm-heat-4 { background: color-mix(in srgb, var(--color-blue-500, #3b82f6) 92%, transparent); }
.garm-page .garm-heat-future { display: block; background: transparent; }
.garm-page button.garm-heat-cell:hover,
.garm-page button.garm-heat-cell:focus,
.garm-page button.garm-heat-cell:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--color-blue-500, #3b82f6) 70%, transparent);
}
.garm-page button.garm-heat-picked,
.garm-page button.garm-heat-picked:hover,
.garm-page button.garm-heat-picked:focus,
.garm-page button.garm-heat-picked:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 1.5px var(--color-blue-500, #3b82f6);
}
.garm-heat-legend { display: flex; justify-content: flex-end; align-items: center; gap: 2px; padding-top: 6px; color: var(--dsw-alias-label-secondary, #5c5c66); font-size: 10px; }
.garm-heat-legend .garm-heat-cell { width: 10px; height: 10px; }
.garm-key {
  box-sizing: border-box;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12));
  background: var(--dsw-alias-bg-layer-3, var(--dsw-alias-bg-layer-1, #fff));
  border-radius: 12px;
  list-style: none;
  color: var(--dsw-alias-label-primary, #1c1c1e);
  font-family: var(--dsw-font-family, "PingFang SC", "Segoe UI", sans-serif);
  font-size: 14px;
  line-height: 22px;
}
.garm-key-open { background: var(--dsw-alias-bg-layer-2, #f3f4f6); border-color: var(--dsw-alias-label-dimmed, rgba(0, 0, 0, 0.28)); }
.garm-key-header {
  appearance: none;
  width: 100%;
  margin: 0;
  padding: 14px 16px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 12px;
}
.garm-key-header:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4d6bfe); outline-offset: -2px; }
.garm-key-head { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.garm-key-name { font-size: 15px; font-weight: 600; line-height: 1.4; }
.garm-key-desc { color: var(--dsw-alias-label-tertiary, #8a8a94); font-size: 13px; line-height: 1.5; }
.garm-key-badge, .garm-key-badge-muted {
  flex: none;
  border-radius: 999px;
  padding: 1px 8px;
  font-size: 11px;
  font-weight: 500;
  line-height: 17px;
  background: var(--dsw-alias-bg-module-platform, rgba(0, 0, 0, 0.06));
  color: var(--dsw-alias-label-secondary, #5c5c66);
}
.garm-key-badge-muted { color: var(--dsw-alias-label-tertiary, #8a8a94); }
.garm-key-chevron { flex: none; color: var(--dsw-alias-label-tertiary, #8a8a94); transition: transform .16s; }
.garm-key-chevron-open { transform: rotate(180deg); }
.garm-key-body { border-top: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12)); margin: 0 16px; padding: 12px 0 8px; }
.garm-key-note, .garm-key-error { margin: 0 0 8px; font-size: 12px; line-height: 1.5; }
.garm-key-note { color: var(--dsw-alias-label-tertiary, #8a8a94); }
.garm-key-error { color: var(--dsw-alias-state-error-primary, #c2410c); }
.garm-key-field { display: flex; flex-direction: column; gap: 6px; }
.garm-key-field label { font-size: 13px; font-weight: 500; color: var(--dsw-alias-label-secondary, #5c5c66); }
.garm-key-field input {
  box-sizing: border-box;
  width: 100%;
  height: 36px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12));
  border-radius: 8px;
  padding: 0 10px;
  background: var(--dsw-alias-bg-layer-1, #fff);
  color: inherit;
  font: inherit;
}
.garm-key-field input:focus { outline: none; border-color: var(--dsw-alias-brand-primary, #4d6bfe); }
.garm-key-footer { display: flex; justify-content: flex-end; align-items: center; gap: 8px; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12)); }
.garm-key-footer a, .garm-key-quiet, .garm-key-save {
  appearance: none;
  height: auto;
  border-radius: 8px;
  padding: 5px 14px;
  font: inherit;
  font-size: 13px;
  line-height: 1.5;
  text-decoration: none;
  cursor: pointer;
}
.garm-key-footer a, .garm-key-quiet {
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12));
  background: transparent;
  color: var(--dsw-alias-label-secondary, #5c5c66);
}
.garm-key-save { border: 1px solid transparent; background: var(--dsw-alias-label-primary, #1c1c1e); color: var(--dsw-alias-bg-layer-3, #fff); }
.garm-key-quiet:disabled, .garm-key-save:disabled { opacity: 0.4; cursor: default; }
@media (max-width: 720px) {
  .garm-wrap { padding: 20px 16px 32px; }
  .garm-overview { grid-template-columns: minmax(0, 1fr); }
  .garm-metrics, .garm-metrics-main { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .garm-status { align-items: flex-start; }
}
@container garmin (max-width: 760px) {
  .garm-overview { grid-template-columns: minmax(0, 1fr); }
  .garm-metrics, .garm-metrics-main { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .garm-status { align-items: flex-start; }
}
@container garmin (max-width: 480px) {
  .garm-wrap { padding: 20px 16px 32px; }
  .garm-metrics, .garm-metrics-main, .garm-metrics-rest { grid-template-columns: minmax(0, 1fr); }
  .garm-page button.garm-heat-cell, .garm-page .garm-heat-future { --garm-heat-size: 16px; }
}
`

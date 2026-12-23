import { useEffect, useState } from 'react'
import { Heatmap } from './heat.tsx'
import { GARMIN_KEY_CHANGED } from './key-card.tsx'
import { weekday } from '../host/dates.ts'
import { activityTypeLabel, averageOf, formatCount, formatDelta, formatDistance, formatExpiry, formatHours, formatHrvStatus, formatMaybeDecimal, formatMeters, formatPace, formatSaved, formatSigned, formatSleepDelta, formatSpan, formatSpeed, formatWhen, usesSpeed } from '../shared/format.ts'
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

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

function isStatus(value: StatusView | TodayView | CacheMiss): value is StatusView {
  return 'configured' in value
}

function isToday(value: StatusView | TodayView | CacheMiss): value is TodayView {
  return 'date' in value && 'series' in value
}

export function GarminPage({ call, analyze }: { call: Call, analyze?: (date?: string) => Promise<void> }) {
  const [status, setStatus] = useState<StatusView | undefined>()
  const [today, setToday] = useState<TodayView | undefined>()
  const [error, setError] = useState<string | undefined>()
  const [refreshing, setRefreshing] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)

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

  const analyzeToday = async () => {
    if (!analyze || analyzing) return
    setAnalyzing(true)
    setError(undefined)
    try {
      await analyze(today?.date)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '健康分析没有打开')
    } finally {
      setAnalyzing(false)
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
  const featured = today?.activities[0]
  const rest = today?.activities.slice(1) ?? []

  return (
    <div className="garm-page">
      <div className="garm-wrap">
        <header className="garm-hero">
          <div className="garm-hero-copy">
            <p className="garm-kicker">佳明仪表盘</p>
            <h1>{today ? dateHeading(today.date) : '今天的手表数据'}</h1>
            <p className="garm-hero-sub">
              {today ? '近 7 天只读数据' : 'Personal API，只读你自己的手表数据。'}
              {today && refreshing && <span className="garm-chip">正在更新</span>}
              {today && !refreshing && formatSaved(today.savedAt, status?.timeZone) && <span className="garm-chip">更新于 {formatSaved(today.savedAt, status?.timeZone)}</span>}
            </p>
          </div>
          <div className="garm-hero-side">
            <div className="garm-status-pill">
              <span className={connected ? 'garm-dot garm-dot-ok' : status?.token === 'failed' ? 'garm-dot garm-dot-bad' : 'garm-dot'} />
              <span>{stateLabel}</span>
            </div>
            {connected && statusLine(status) && <p className="garm-note">{statusLine(status)}</p>}
            <div className="garm-hero-actions">
              {connected && today && analyze && (
                <button type="button" className="garm-analyze" disabled={analyzing || refreshing} onClick={() => void analyzeToday()}>
                  {analyzing ? '正在打开' : '分析今天'}
                </button>
              )}
              <button type="button" className="garm-quiet" disabled={refreshing || analyzing} onClick={() => void (connected ? refresh() : open())}>
                {connected ? '刷新' : '检查连接'}
              </button>
            </div>
          </div>
        </header>

        <section className="garm-board" aria-label="今天">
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
              <div className={(today.heat?.length ?? 0) > 0 ? 'garm-feature garm-feature-3' : 'garm-feature'}>
                <SleepCard today={today} />
                <StepsCard today={today} />
                {(today.heat?.length ?? 0) > 0 && <Heatmap days={today.heat} today={today.date} />}
              </div>
              <div className="garm-vitals">
                <Vital tone="heart" label="静息心率" value={formatCount(today.restingHeartRate)} unit="次/分" detail={heartDetail(today)} delta={compactDelta(formatDelta(today.restingHeartRate, previous(today.series.restingHeartRate)))} points={today.series.restingHeartRate} />
                <Vital tone="hrv" label="HRV" value={formatCount(today.hrv)} unit={today.hrv == null ? undefined : '毫秒'} detail={hrvDetail(today)} delta={compactDelta(formatDelta(today.hrv, previous(today.series.hrv ?? [])))} points={today.series.hrv ?? []} />
                <Vital tone="stress" label="压力" value={formatCount(today.stress)} detail={stressDetail(today)} delta={compactDelta(formatDelta(today.stress, previous(today.series.stress)))} points={today.series.stress} />
                <Vital tone="battery" label="身体电量" value={formatCount(today.bodyBattery)} detail={batteryDetail(today)} delta={compactDelta(formatDelta(today.bodyBattery, previous(today.series.bodyBattery)))} points={today.series.bodyBattery} />
                <Vital tone="oxygen" label="血氧" value={today.pulseOx == null ? '—' : formatMaybeDecimal(today.pulseOx)} unit={today.pulseOx == null ? undefined : '%'} detail={oxygenDetail(today)} delta={compactDelta(formatDelta(today.pulseOx, previous(today.series.pulseOx)))} points={today.series.pulseOx} />
                <Vital tone="breath" label="呼吸" value={formatMaybeDecimal(today.respiration)} unit={today.respiration == null ? undefined : '次/分'} detail={breathDetail(today)} delta={compactDelta(formatDelta(today.respiration, previous(today.series.respiration)))} points={today.series.respiration} />
              </div>
              <div>
                <section className="garm-acts" aria-label="近 7 天活动">
                  <div className="garm-acts-head">
                    <h2>近 7 天活动</h2>
                    <span className="garm-note">{today.activities.length === 0 ? '没有记录' : `${today.activities.length} 次`}</span>
                  </div>
                  {today.activities.length === 0 && <p className="garm-empty">这 7 天没有活动</p>}
                  {featured && <ActivityCard activity={featured} featured />}
                  {rest.length > 0 && (
                    <ul className="garm-activities">
                      {rest.map(activity => <ActivityCard key={activity.id} activity={activity} />)}
                    </ul>
                  )}
                </section>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}

function dateHeading(iso: string): string {
  return `${Number(iso.slice(5, 7))}月${Number(iso.slice(8, 10))}日 · 星期${WEEKDAYS[weekday(iso)]}`
}

function SleepCard({ today }: { today: TodayView }) {
  const parts = sleepParts(today.sleepSeconds)
  return (
    <article className="garm-card garm-feature-card garm-tone-sleep">
      <div className="garm-card-top">
        <span>睡眠</span>
        {formatSleepDelta(today.sleepSeconds, previous(today.series.sleep)) && <em className="garm-delta">{formatSleepDelta(today.sleepSeconds, previous(today.series.sleep))}</em>}
      </div>
      {parts ? (
        <p className="garm-hero-num">
          <strong>{parts.hours}</strong><small>小时</small>
          <strong>{parts.minutes}</strong><small>分</small>
        </p>
      ) : <p className="garm-hero-num"><strong>—</strong></p>}
      <p className="garm-card-detail">{sleepDetail(today)}</p>
      <SleepStages today={today} />
      <div className="garm-feature-chart">
        <Sparkline tone="sleep" points={today.series.sleep} tall />
        <p className="garm-card-foot">近 7 天</p>
      </div>
    </article>
  )
}

function StepsCard({ today }: { today: TodayView }) {
  const goal = today.stepGoal
  const steps = today.steps
  const ratio = goal != null && goal > 0 && steps != null ? Math.min(1, steps / goal) : null
  return (
    <article className="garm-card garm-feature-card garm-tone-steps">
      <div className="garm-card-top">
        <span>步数</span>
        {formatDelta(today.steps, previous(today.series.steps)) && <em className="garm-delta">{formatDelta(today.steps, previous(today.series.steps))}</em>}
      </div>
      <p className="garm-hero-num"><strong>{formatCount(today.steps)}</strong><small>步</small></p>
      <p className="garm-card-detail">{stepDetail(today)}</p>
      <div className="garm-meter">
        {ratio != null ? (
          <div className="garm-goal" aria-label={`完成目标 ${Math.round(ratio * 100)}%`}>
            <span style={{ width: `${Math.max(4, ratio * 100)}%` }} />
          </div>
        ) : <div className="garm-goal" aria-hidden="true" />}
      </div>
      <StepFacts today={today} />
      <div className="garm-feature-chart">
        <Sparkline tone="steps" points={today.series.steps} tall />
        <p className="garm-card-foot">近 7 天</p>
      </div>
    </article>
  )
}

function Vital({ tone, label, value, unit, detail, delta, points }: {
  tone: string
  label: string
  value: string
  unit?: string
  detail?: string
  delta?: string
  points: DayPoint[]
}) {
  return (
    <article className={`garm-card garm-vital garm-tone-${tone}`}>
      <div className="garm-card-top">
        <span>{label}</span>
        {delta && <em className="garm-delta">{delta}</em>}
      </div>
      <p className="garm-vital-num"><strong>{value}</strong>{unit && <small>{unit}</small>}</p>
      <p className="garm-card-detail">{detail || '\u00a0'}</p>
      <Sparkline tone={tone} points={points} />
    </article>
  )
}

function Sparkline({ tone, points, tall }: { tone: string, points: DayPoint[], tall?: boolean }) {
  const width = 240
  const height = tall ? 56 : 36
  const plotted = plot(points, width, height)
  const line = linePath(plotted)
  const area = areaPath(plotted, height)
  const latest = points.at(-1)?.date
  return (
    <div className={tall ? 'garm-spark garm-spark-tall' : 'garm-spark'}>
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
        {area && <path className="garm-spark-area" d={area} />}
        {line && <path className="garm-spark-line" d={line} />}
        {plotted.map(item => item.y == null ? null : (
          <circle key={item.point.date} className={item.point.date === latest ? 'garm-spark-dot garm-spark-dot-today' : 'garm-spark-dot'} cx={item.x} cy={item.y} r={item.point.date === latest ? 3.2 : 2.2} />
        ))}
      </svg>
      <div className="garm-spark-hits">
        {points.map(point => (
          <span key={point.date} title={sparkTip(tone, point)}>{Number(point.date.slice(8))}</span>
        ))}
      </div>
    </div>
  )
}

function plot(points: DayPoint[], width: number, height: number): Array<{ x: number, y: number | null, point: DayPoint }> {
  const nums = points.map(point => point.value).filter((value): value is number => value != null)
  const min = nums.length > 0 ? Math.min(...nums) : 0
  const max = nums.length > 0 ? Math.max(...nums) : 1
  const span = Math.max(max - min, Math.abs(max) * 0.12, 1)
  const padX = 4
  const padY = 6
  return points.map((point, index) => {
    const x = padX + (points.length <= 1 ? (width - padX * 2) / 2 : index * (width - padX * 2) / (points.length - 1))
    if (point.value == null) return { x, y: null, point }
    const y = height - padY - ((point.value - min) / span) * (height - padY * 2)
    return { x, y, point }
  })
}

function linePath(points: Array<{ x: number, y: number | null }>): string {
  let path = ''
  let drawing = false
  for (const point of points) {
    if (point.y == null) {
      drawing = false
      continue
    }
    path += `${drawing ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)} `
    drawing = true
  }
  return path.trim()
}

function areaPath(points: Array<{ x: number, y: number | null }>, height: number): string {
  const usable = points.filter((point): point is { x: number, y: number } => point.y != null)
  if (usable.length < 2) return ''
  const first = usable[0]!
  const last = usable[usable.length - 1]!
  return `${linePath(points)} L${last.x.toFixed(1)} ${height} L${first.x.toFixed(1)} ${height} Z`
}

function sparkTip(tone: string, point: DayPoint): string {
  if (point.value == null) return `${Number(point.date.slice(8))}日 没有数据`
  return `${Number(point.date.slice(8))}日 ${formatBarValue(tone, point.value)}`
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

function ActivityCard({ activity, featured }: { activity: ActivityView, featured?: boolean }) {
  const type = activityTypeLabel(activity.type)
  const place = activity.location && activity.location !== activity.name ? activity.location : undefined
  const stats = activityStats(activity)
  const primary = stats.slice(0, 4)
  const secondary = featured ? stats.slice(4) : stats
  const body = (
    <>
      <div className="garm-activity-top">
        <div className="garm-activity-title">
          <span className="garm-activity-name">{activity.name}</span>
          {type && <span className="garm-chip">{type}</span>}
        </div>
        <span className="garm-note">{formatWhen(activity.when)}</span>
      </div>
      {place && <p className="garm-note">{place}</p>}
      {featured && primary.length > 0 && (
        <div className="garm-act-primary">
          {primary.map(stat => (
            <div key={stat.label}>
              <span>{stat.label}</span>
              <strong>{stat.value}</strong>
            </div>
          ))}
        </div>
      )}
      <div className="garm-activity-stats">
        {(featured ? secondary : stats).map(stat => (
          <div key={stat.label} className="garm-activity-stat">
            <span>{stat.label}</span>
            <strong>{stat.value}</strong>
          </div>
        ))}
      </div>
    </>
  )
  if (featured) return <article className="garm-card garm-activity garm-activity-featured">{body}</article>
  return <li className="garm-card garm-activity">{body}</li>
}

function previous(points: DayPoint[]): number | null {
  return points.length >= 2 ? points[points.length - 2]!.value : null
}

function compactDelta(delta: string | undefined): string | undefined {
  if (!delta) return undefined
  if (delta === '与昨日持平') return '持平'
  return delta.replace('较昨日 ', '')
}

function sleepParts(seconds: number | null): { hours: string, minutes: string } | null {
  if (seconds == null) return null
  const total = Math.max(0, Math.round(seconds))
  return { hours: String(Math.floor(total / 3600)), minutes: String(Math.floor((total % 3600) / 60)) }
}

function sleepDetail(today: TodayView): string {
  const parts: string[] = []
  if (today.sleepScore != null) parts.push(`评分 ${formatCount(today.sleepScore)}`)
  if (today.sleepStart && today.sleepEnd) parts.push(`${today.sleepStart}–${today.sleepEnd}`)
  return parts.length > 0 ? parts.join(' · ') : '昨晚睡眠'
}

function SleepStages({ today }: { today: TodayView }) {
  const stages = [
    { key: 'deep', label: '深睡', seconds: today.deepSleepSeconds },
    { key: 'light', label: '浅睡', seconds: today.lightSleepSeconds },
    { key: 'rem', label: 'REM', seconds: today.remSleepSeconds },
    { key: 'awake', label: '清醒', seconds: today.awakeSleepSeconds },
  ].filter((stage): stage is { key: string, label: string, seconds: number } => stage.seconds != null && stage.seconds > 0)
  const total = stages.reduce((sum, stage) => sum + stage.seconds, 0)
  return (
    <>
      <div className="garm-meter">
        {total > 0 ? (
          <div className="garm-stages" aria-hidden="true">
            {stages.map(stage => <span key={stage.key} className={`garm-stage garm-stage-${stage.key}`} style={{ width: `${(stage.seconds / total) * 100}%` }} />)}
          </div>
        ) : <div className="garm-stages" aria-hidden="true" />}
      </div>
      <FactGrid items={stages.map(stage => ({ key: stage.key, label: stage.label, value: formatSpan(stage.seconds) }))} />
    </>
  )
}

function StepFacts({ today }: { today: TodayView }) {
  const items: Array<{ key: string, label: string, value: string }> = []
  if (today.calories != null) items.push({ key: 'calories', label: '消耗', value: `${formatCount(today.calories)} 千卡` })
  if (today.distanceMeters != null && today.distanceMeters > 0) items.push({ key: 'distance', label: '距离', value: formatDistance(today.distanceMeters) })
  if (today.intensityMinutes != null) {
    items.push({
      key: 'intensity',
      label: '本周强度',
      value: today.intensityGoal != null ? `${formatCount(today.intensityMinutes)}/${formatCount(today.intensityGoal)} 分` : `${formatCount(today.intensityMinutes)} 分`,
    })
  } else if (today.stepGoal != null) {
    items.push({ key: 'goal', label: '目标', value: formatCount(today.stepGoal) })
  }
  if (today.steps != null && today.stepGoal != null && today.stepGoal > 0) {
    items.push({ key: 'done', label: '完成', value: `${Math.round((today.steps / today.stepGoal) * 100)}%` })
  }
  return <FactGrid items={items} />
}

function FactGrid({ items }: { items: Array<{ key: string, label: string, value: string }> }) {
  return (
    <div className="garm-facts">
      {items.map(item => (
        <div key={item.key} className="garm-fact">
          <span>{item.label}</span>
          <strong>{item.value}</strong>
        </div>
      ))}
    </div>
  )
}

function stepDetail(today: TodayView): string {
  if (today.steps != null && today.stepGoal != null && today.stepGoal > 0) {
    const gap = today.steps - today.stepGoal
    if (gap > 0) return `超出目标 ${formatCount(gap)} 步`
    if (gap < 0) return `还差 ${formatCount(-gap)} 步`
    return '刚好完成目标'
  }
  if (today.stepGoal != null) return `目标 ${formatCount(today.stepGoal)}`
  return '今日步数'
}

function hrvDetail(today: TodayView): string | undefined {
  const parts: string[] = []
  if (today.hrvWeeklyAvg != null) parts.push(`周均 ${formatCount(today.hrvWeeklyAvg)}`)
  const status = formatHrvStatus(today.hrvStatus)
  if (status) parts.push(status)
  return parts.length > 0 ? parts.join(' · ') : undefined
}

function heartDetail(today: TodayView): string | undefined {
  const parts: string[] = []
  if (today.minHeartRate != null && today.maxHeartRate != null) {
    parts.push(`${formatCount(today.minHeartRate)}–${formatCount(today.maxHeartRate)}`)
  }
  const week = averageOf(today.series.restingHeartRate.map(point => point.value))
  if (week != null) parts.push(`7日均 ${formatCount(week)}`)
  return parts.length > 0 ? parts.join(' · ') : undefined
}

function stressDetail(today: TodayView): string {
  const parts: string[] = []
  if (today.stressRestSeconds != null) parts.push(`休${formatSpan(today.stressRestSeconds)}`)
  if (today.stressLowSeconds != null) parts.push(`低${formatSpan(today.stressLowSeconds)}`)
  if (today.stressMediumSeconds != null) parts.push(`中${formatSpan(today.stressMediumSeconds)}`)
  if (today.stressHighSeconds != null) parts.push(`高${formatSpan(today.stressHighSeconds)}`)
  return parts.length > 0 ? parts.join(' · ') : '日均'
}

function batteryDetail(today: TodayView): string {
  const parts: string[] = []
  if (today.bodyBatteryCharged != null) parts.push(`充电 ${formatSigned(today.bodyBatteryCharged)}`)
  if (today.bodyBatteryDrained != null) parts.push(`消耗 ${formatSigned(today.bodyBatteryDrained > 0 ? -today.bodyBatteryDrained : today.bodyBatteryDrained)}`)
  return parts.length > 0 ? parts.join(' · ') : '今日'
}

function oxygenDetail(today: TodayView): string {
  return today.pulseOxMin == null ? '日均' : `最低 ${formatMaybeDecimal(today.pulseOxMin)}%`
}

function breathDetail(today: TodayView): string {
  if (today.respirationMin == null || today.respirationMax == null) return '日均'
  return `${formatMaybeDecimal(today.respirationMin)}–${formatMaybeDecimal(today.respirationMax)} 次/分`
}

function formatBarValue(tone: string, value: number): string {
  if (tone === 'sleep') return formatHours(value)
  if (tone === 'oxygen') return `${formatMaybeDecimal(value)}%`
  if (tone === 'breath') return `${formatMaybeDecimal(value)} 次/分`
  if (tone === 'heart') return `${formatCount(value)} 次/分`
  return formatCount(value)
}

function statusLine(status: StatusView | undefined): string {
  if (!status?.configured) return ''
  const expiry = formatExpiry(status.expiresAt, status.timeZone)
  const source = status.keySource === 'env' ? '环境变量' : '本机文件'
  const region = status.region === 'global' ? '国际区' : '中国区'
  return expiry ? `${region} · ${source} · 令牌有效至 ${expiry}` : `${region} · ${source}`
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
  background:
    radial-gradient(900px 280px at 8% -8%, rgba(94, 196, 176, 0.22), transparent 58%),
    radial-gradient(760px 260px at 96% 0%, rgba(126, 146, 255, 0.18), transparent 52%),
    transparent;
  font-family: var(--dsw-font-family, "PingFang SC", "Segoe UI", sans-serif);
  font-size: var(--dsh-content-font-size, 14px);
  font-weight: 400;
  line-height: 22px;
  font-synthesis: none;
  container: garmin / inline-size;
}
body[data-ds-dark-theme] .garm-page,
.preview-dark .garm-page {
  background:
    radial-gradient(900px 280px at 8% -8%, rgba(45, 140, 128, 0.18), transparent 58%),
    radial-gradient(760px 260px at 96% 0%, rgba(88, 104, 196, 0.16), transparent 52%),
    transparent;
}
.garm-page button, .garm-page input { font-family: inherit; font-size: inherit; font-weight: inherit; line-height: inherit; }
.garm-wrap { box-sizing: border-box; max-width: 1120px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; padding: 22px 20px 32px; }
.garm-hero { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; }
.garm-kicker, .garm-hero-sub, .garm-note, .garm-card-top span, .garm-card-detail, .garm-card-foot, .garm-activity-name + span {
  color: var(--dsw-alias-label-secondary, #5c5c66);
}
.garm-kicker { margin: 0 0 4px; font-size: 12px; letter-spacing: 0.08em; }
.garm-hero h1 { margin: 0; font-size: 28px; line-height: 36px; font-weight: 650; letter-spacing: -0.03em; }
.garm-hero-sub, .garm-note, .garm-error, .garm-card-detail, .garm-card-foot { margin: 0; font-size: 13px; line-height: 20px; }
.garm-hero-side { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
.garm-hero-actions { display: flex; align-items: center; gap: 4px; }
.garm-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #fff) 78%, transparent);
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.08));
  font-size: 13px;
  font-weight: 500;
}
.garm-board { display: flex; flex-direction: column; gap: 10px; }
.garm-dot { flex: none; width: 8px; height: 8px; border-radius: 99px; background: var(--dsw-alias-label-tertiary, #8a8a94); }
.garm-dot-ok { background: var(--dsw-alias-state-success-primary, #16803c); }
.garm-dot-bad { background: var(--dsw-alias-state-error-primary, #c2410c); }
.garm-page button, .garm-actions a {
  height: 32px;
  padding: 0 12px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12));
  border-radius: 8px;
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
.garm-page button.garm-analyze {
  border-color: transparent;
  background: var(--dsw-alias-brand-primary, #4d6bfe);
  color: #fff;
}
.garm-page button.garm-analyze:hover { background: var(--dsw-alias-brand-primary, #4d6bfe); filter: brightness(1.05); }
.garm-page button.garm-analyze:disabled { color: #fff; }
.garm-page button:disabled { color: var(--dsw-alias-label-tertiary, #8a8a94); cursor: default; opacity: 0.55; }
.garm-error { color: var(--dsw-alias-state-error-primary, #c2410c); }
.garm-chip { margin-left: 8px; font-size: 12px; font-weight: 400; color: var(--dsw-alias-label-tertiary, #8a8a94); }
.garm-feature { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; align-items: stretch; }
.garm-feature-3 { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) max-content; }
.garm-feature-3 > .garm-heat-card { align-self: stretch; width: auto; }
.garm-vitals { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px; }
.garm-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  padding: 12px 12px 10px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12)) 80%, transparent);
  border-radius: 16px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #fff) 82%, transparent);
  box-shadow: 0 10px 28px rgba(36, 52, 74, 0.06);
  backdrop-filter: blur(14px);
}
body[data-ds-dark-theme] .garm-card,
.preview-dark .garm-card {
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #2c2c2e) 88%, transparent);
  box-shadow: none;
}
.garm-card-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.garm-card-top span { min-width: 0; font-size: 13px; line-height: 18px; font-weight: 500; }
.garm-delta { flex: none; font-style: normal; font-size: 11px; color: var(--dsw-alias-label-tertiary, #8a8a94); font-variant-numeric: tabular-nums; }
.garm-hero-num, .garm-vital-num { margin: 2px 0 0; display: flex; align-items: baseline; gap: 4px; flex-wrap: wrap; }
.garm-hero-num strong { font-size: 30px; font-weight: 650; line-height: 36px; letter-spacing: -0.04em; font-variant-numeric: tabular-nums; }
.garm-hero-num small, .garm-vital-num small { font-size: 12px; color: var(--dsw-alias-label-secondary, #5c5c66); }
.garm-vital { min-height: 0; }
.garm-vital .garm-spark { margin-top: 6px; }
.garm-vital-num strong { font-size: 22px; font-weight: 650; line-height: 28px; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
.garm-card-detail, .garm-card-foot { color: var(--dsw-alias-label-secondary, #5c5c66); }
.garm-card-foot { margin: 0; padding-top: 4px; font-size: 11px; }
.garm-feature-card { min-height: 0; }
.garm-feature-card .garm-card-detail { min-height: 20px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.garm-feature-chart { margin-top: auto; }
.garm-meter { height: 8px; margin: 4px 0 6px; }
.garm-goal, .garm-stages { height: 8px; border-radius: 99px; overflow: hidden; }
.garm-goal { background: color-mix(in srgb, var(--color-blue-500, #3b82f6) 16%, transparent); }
.garm-goal span { display: block; height: 100%; border-radius: inherit; background: var(--color-blue-500, #3b82f6); }
.garm-stages { display: flex; background: color-mix(in srgb, var(--dsw-alias-label-secondary, #8a8a94) 12%, transparent); }
.garm-stage { display: block; height: 100%; }
.garm-stage-deep { background: #4338ca; }
.garm-stage-light { background: #818cf8; }
.garm-stage-rem { background: #c4b5fd; }
.garm-stage-awake { background: #cbd5e1; }
.garm-facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 10px; min-height: 60px; }
.garm-fact { min-width: 0; }
.garm-fact span { display: block; color: var(--dsw-alias-label-tertiary, #8a8a94); font-size: 11px; line-height: 16px; }
.garm-fact strong { display: block; color: var(--dsw-alias-label-primary, #1c1c1e); font-size: 13px; font-weight: 600; line-height: 18px; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.garm-vital .garm-card-detail { min-height: 32px; font-size: 12px; line-height: 16px; }
.garm-spark { margin-top: 6px; }
.garm-spark svg { display: block; width: 100%; height: 28px; overflow: visible; }
.garm-spark-tall svg { height: 44px; }
.garm-spark-area { fill: color-mix(in srgb, currentColor 16%, transparent); }
.garm-spark-line { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.garm-spark-dot { fill: color-mix(in srgb, currentColor 55%, var(--dsw-alias-bg-layer-1, #fff)); }
.garm-spark-dot-today { fill: currentColor; }
.garm-spark-hits { display: flex; justify-content: space-between; margin-top: 2px; color: var(--dsw-alias-label-tertiary, #8a8a94); font-size: 10px; line-height: 12px; font-variant-numeric: tabular-nums; }
.garm-tone-steps { color: var(--color-blue-500, #3b82f6); }
.garm-tone-sleep { color: var(--color-indigo-500, #6366f1); }
.garm-tone-heart { color: var(--color-rose-500, #f43f5e); }
.garm-tone-hrv { color: var(--color-violet-500, #8b5cf6); }
.garm-tone-stress { color: var(--color-amber-500, #f59e0b); }
.garm-tone-battery { color: var(--color-green-500, #22c55e); }
.garm-tone-oxygen { color: var(--color-teal-500, #14b8a6); }
.garm-tone-breath { color: var(--color-cyan-500, #06b6d4); }
.garm-tone-steps .garm-hero-num, .garm-tone-steps .garm-vital-num,
.garm-tone-sleep .garm-hero-num, .garm-tone-sleep .garm-vital-num,
.garm-tone-heart .garm-vital-num, .garm-tone-hrv .garm-vital-num, .garm-tone-stress .garm-vital-num,
.garm-tone-battery .garm-vital-num, .garm-tone-oxygen .garm-vital-num, .garm-tone-breath .garm-vital-num,
.garm-card-top, .garm-card-detail, .garm-card-foot, .garm-spark-hits { color: var(--dsw-alias-label-primary, #1c1c1e); }
.garm-card-top span, .garm-card-detail, .garm-card-foot, .garm-spark-hits { color: var(--dsw-alias-label-secondary, #5c5c66); }
.garm-empty { margin: 0; padding: 18px 8px; text-align: center; color: var(--dsw-alias-label-secondary, #5c5c66); font-size: 13px; }
.garm-acts { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.garm-acts-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding: 4px 2px 0; }
.garm-acts-head h2 { margin: 0; font-size: 15px; line-height: 22px; font-weight: 600; }
.garm-activities { list-style: none; display: flex; flex-direction: column; gap: 8px; margin: 0; padding: 0; }
.garm-activity { gap: 6px; }
.garm-activity-featured { padding: 14px 14px 12px; }
.garm-activity-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.garm-activity-title { display: flex; align-items: center; gap: 8px; min-width: 0; }
.garm-activity-name { font-weight: 600; color: var(--dsw-alias-label-primary, #1c1c1e); }
.garm-activity-title .garm-chip { margin-left: 0; }
.garm-act-primary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-top: 8px; }
.garm-act-primary span { display: block; font-size: 12px; color: var(--dsw-alias-label-tertiary, #8a8a94); }
.garm-act-primary strong { display: block; margin-top: 2px; font-size: 18px; line-height: 24px; font-weight: 650; letter-spacing: -0.03em; color: var(--dsw-alias-label-primary, #1c1c1e); font-variant-numeric: tabular-nums; }
.garm-activity-stats { display: flex; flex-wrap: wrap; gap: 8px 16px; margin-top: 4px; }
.garm-activity-stat { display: flex; flex-direction: column; min-width: 72px; }
.garm-activity-stat span { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary, #8a8a94); }
.garm-activity-stat strong { font-size: 14px; font-weight: 600; line-height: 20px; color: var(--dsw-alias-label-primary, #1c1c1e); font-variant-numeric: tabular-nums; }
.garm-heat-card {
  align-self: stretch;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: max-content;
  max-width: 100%;
  padding: 12px 14px 10px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12)) 80%, transparent);
  border-radius: 16px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #fff) 82%, transparent);
  box-shadow: 0 10px 28px rgba(36, 52, 74, 0.06);
  backdrop-filter: blur(14px);
}
body[data-ds-dark-theme] .garm-heat-card,
.preview-dark .garm-heat-card {
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #2c2c2e) 88%, transparent);
  box-shadow: none;
}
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
.garm-heat-switch { display: flex; gap: 2px; margin-left: auto; padding: 1px; border: 1px solid var(--dsw-alias-border-l2, rgba(0, 0, 0, 0.12)); border-radius: 8px; background: var(--dsw-alias-bg-layer-2, rgba(0, 0, 0, 0.04)); }
.garm-page .garm-heat-btn {
  height: auto;
  min-height: 24px;
  padding: 3px 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, #5c5c66);
  font-size: 11px;
  line-height: 16px;
}
.garm-page .garm-heat-btn:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(0, 0, 0, 0.05)); color: var(--dsw-alias-label-primary, #1c1c1e); }
.garm-page .garm-heat-on, .garm-page .garm-heat-on:hover { background: var(--dsw-alias-label-primary, #1c1c1e); color: var(--dsw-alias-bg-layer-1, #fff); }
.garm-heat { display: flex; justify-content: flex-start; }
.garm-heat-cols { display: flex; gap: 3px; }
.garm-heat-col { position: relative; display: flex; flex-direction: column; justify-content: flex-start; align-items: center; gap: 3px; padding-top: 18px; }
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
.garm-heat-legend { display: flex; justify-content: flex-end; align-items: center; gap: 2px; margin-top: auto; padding-top: 6px; color: var(--dsw-alias-label-secondary, #5c5c66); font-size: 10px; }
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
.garm-key-region { border: 0; margin: 0 0 12px; padding: 0; display: flex; flex-wrap: wrap; gap: 12px 16px; align-items: center; }
.garm-key-region legend { float: left; width: 100%; margin: 0 0 8px; padding: 0; font-size: 13px; font-weight: 500; color: var(--dsw-alias-label-secondary, #5c5c66); }
.garm-key-region label { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--dsw-alias-label-primary, #1c1c1e); cursor: pointer; }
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
@media (max-width: 980px) {
  .garm-feature-3 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .garm-feature-3 > .garm-heat-card { grid-column: 1 / -1; width: max-content; }
  .garm-vitals { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 860px) {
  .garm-wrap { padding: 20px 16px 32px; }
  .garm-hero { align-items: flex-start; }
  .garm-hero-side { align-items: flex-start; }
}
@container garmin (max-width: 980px) {
  .garm-feature-3 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .garm-feature-3 > .garm-heat-card { grid-column: 1 / -1; width: max-content; }
  .garm-vitals { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container garmin (max-width: 860px) {
  .garm-hero { align-items: flex-start; }
  .garm-hero-side { align-items: flex-start; }
}
@container garmin (max-width: 620px) {
  .garm-feature, .garm-feature-3, .garm-vitals, .garm-act-primary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .garm-hero h1 { font-size: 24px; line-height: 32px; }
}
@container garmin (max-width: 420px) {
  .garm-wrap { padding: 20px 16px 32px; }
  .garm-feature, .garm-feature-3, .garm-vitals { grid-template-columns: minmax(0, 1fr); }
  .garm-feature-3 > .garm-heat-card { grid-column: auto; }
  .garm-act-primary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .garm-page button.garm-heat-cell, .garm-page .garm-heat-future { --garm-heat-size: 16px; }
}
`

import { useState } from 'react'
import { addDays } from '../host/dates.ts'
import { formatCount } from '../shared/format.ts'
import type { HeatDay } from '../shared/view.ts'

type Metric = 'steps' | 'calories' | 'activities'

function level(value: number | null, max: number): number {
  if (value == null || value <= 0 || max <= 0) return 0
  const ratio = value / max
  if (ratio <= 0.25) return 1
  if (ratio <= 0.5) return 2
  if (ratio <= 0.75) return 3
  return 4
}

function columnsOf(days: HeatDay[]): HeatDay[][] {
  const columns: HeatDay[][] = []
  for (let index = 0; index < days.length; index += 7) {
    const column = days.slice(index, index + 7)
    const sunday = column[0]?.date
    while (column.length < 7 && sunday) {
      column.push({ date: addDays(sunday, column.length), steps: null, calories: null, activities: null })
    }
    columns.push(column)
  }
  return columns
}

function showMonth(column: HeatDay[], index: number): boolean {
  const sunday = column[0]?.date
  const saturday = column[6]?.date
  if (!sunday || !saturday) return false
  if (index === 0) return true
  if (sunday.slice(0, 7) !== saturday.slice(0, 7)) return true
  return sunday.slice(8, 10) === '01'
}

function dayText(iso: string): string {
  return `${Number(iso.slice(5, 7))}月${Number(iso.slice(8, 10))}日`
}

function valueOf(day: HeatDay, metric: Metric): number | null {
  if (metric === 'steps') return day.steps
  if (metric === 'calories') return day.calories
  return day.activities
}

function describe(day: HeatDay, metric: Metric): string {
  const value = valueOf(day, metric)
  if (value == null) return '没有数据'
  if (metric === 'activities') return value <= 0 ? '没有活动' : `${formatCount(value)} 次活动`
  if (value <= 0) return '没有记录'
  return metric === 'steps' ? `${formatCount(value)} 步` : `${formatCount(value)} 千卡`
}

export function Heatmap({ days, today }: { days: HeatDay[], today: string }) {
  const [metric, setMetric] = useState<Metric>('steps')
  const [selected, setSelected] = useState<string | undefined>()
  const columns = columnsOf(days)
  const max = Math.max(...days.map(day => valueOf(day, metric) ?? 0), 0)
  const picked = days.find(day => day.date === selected)
  const summary = picked ? `${dayText(picked.date)} · ${describe(picked, metric)}` : '按日期筛选'

  return (
    <section className="garm-heat-card" aria-label="活跃度">
      <div className="garm-heat-head">
        <span className="garm-heat-title">
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <path d="M8 4.8V8.2l2.2 1.4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          活跃度
        </span>
        <span className="garm-heat-sub">{summary}</span>
        <div className="garm-heat-switch" role="group" aria-label="指标">
          <button type="button" className={metric === 'steps' ? 'garm-heat-btn garm-heat-on' : 'garm-heat-btn'} aria-pressed={metric === 'steps'} onClick={() => setMetric('steps')}>步数</button>
          <button type="button" className={metric === 'calories' ? 'garm-heat-btn garm-heat-on' : 'garm-heat-btn'} aria-pressed={metric === 'calories'} onClick={() => setMetric('calories')}>消耗</button>
          <button type="button" className={metric === 'activities' ? 'garm-heat-btn garm-heat-on' : 'garm-heat-btn'} aria-pressed={metric === 'activities'} onClick={() => setMetric('activities')}>活动</button>
        </div>
      </div>
      <div className="garm-heat" role="group" aria-label="活跃度">
        <div className="garm-heat-cols">
          {columns.map((column, index) => {
            const saturday = column[6]?.date ?? ''
            return (
              <div key={column[0]?.date ?? index} className="garm-heat-col">
                {showMonth(column, index) && <span className="garm-heat-mon">{Number(saturday.slice(5, 7))}月</span>}
                {column.map(day => {
                  if (day.date > today) return <span key={day.date} className="garm-heat-cell garm-heat-future" aria-hidden="true" />
                  const rank = level(valueOf(day, metric), max)
                  const label = `${dayText(day.date)} ${describe(day, metric)}`
                  const on = selected === day.date
                  return (
                    <button
                      key={day.date}
                      type="button"
                      className={`garm-heat-cell garm-heat-${rank}${on ? ' garm-heat-picked' : ''}`}
                      aria-label={label}
                      aria-pressed={on}
                      title={label}
                      onMouseDown={event => event.preventDefault()}
                      onClick={() => setSelected(on ? undefined : day.date)}
                    />
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
      <div className="garm-heat-legend" aria-hidden="true">
        <span>少</span>
        {[0, 1, 2, 3, 4].map(rank => <span key={rank} className={`garm-heat-cell garm-heat-${rank}`} />)}
        <span>多</span>
      </div>
    </section>
  )
}

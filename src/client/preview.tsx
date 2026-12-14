import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { GarminKeyCard } from './key-card.tsx'
import { ensureGarminStyle, GarminPage, type Call } from './page.tsx'
import { addDays, heatStart, inclusiveDays } from '../host/dates.ts'
import type { ActivityView, DayPoint, HeatDay, StatusView, TodayView } from '../shared/view.ts'

const DATES = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']

function sampleHeat(): HeatDay[] {
  const end = '2026-12-13'
  const start = heatStart(end)
  return Array.from({ length: inclusiveDays(start, end) }, (_, index) => {
    const quiet = index % 11 === 0
    const date = addDays(start, index)
    const steps = quiet ? 0 : [900, 2200, 6400, 15400, 4800, 800, 300][index % 7] ?? 0
    const activities = date === '2026-12-12' || date === '2026-12-11' ? 1 : quiet ? 0 : index % 9 === 4 ? 2 : index % 4 === 0 ? 1 : 0
    return { date, steps, calories: quiet ? 80 : Math.round(steps / 12), activities }
  })
}

function week(values: number[]): DayPoint[] {
  return DATES.map((date, index) => ({ date, value: values[index] ?? null }))
}

const connected: StatusView = {
  region: 'cn',
  baseUrl: 'https://personal.connectapi.garmin.cn',
  configured: true,
  keySource: 'file',
  keyFile: '/Users/hyx/.dsh/garmin-personal-api-key',
  readableByOthers: false,
  token: 'ok',
  expiresAt: '2026-12-14T02:00:00.000Z',
}

const today: TodayView = {
  date: '2026-12-13',
  steps: 1090,
  stepGoal: 5380,
  calories: 1169,
  restingHeartRate: 62,
  minHeartRate: 52,
  maxHeartRate: 118,
  stress: 29,
  sleepSeconds: 7 * 3600 + 29 * 60,
  sleepScore: 87,
  bodyBattery: 46,
  respiration: 14.2,
  pulseOx: 96,
  heat: sampleHeat(),
  series: {
    steps: week([4200, 6100, 2800, 5400, 3900, 980, 1090]),
    sleep: week([25920, 23040, 29160, 27000, 24480, 25560, 26940]),
    restingHeartRate: week([58, 60, 57, 61, 59, 64, 62]),
    stress: week([22, 31, 18, 27, 35, 26, 29]),
    bodyBattery: week([72, 55, 81, 64, 40, 38, 46]),
    respiration: week([13.4, 14.1, 13.8, 15.2, 14.6, 14, 14.2]),
    pulseOx: week([97, 96, 98, 97, 95, 96, 96]),
  },
  activities: [
    {
      id: '1',
      name: '海淀区',
      type: 'cycling',
      when: '2026-12-12 18:20:00',
      location: '海淀区',
      distanceMeters: 23059,
      durationSeconds: 4328,
      movingSeconds: 4248,
      averageSpeed: 5.33,
      calories: 419,
      averageHeartRate: 146,
      maxHeartRate: 182,
      elevationGain: 28,
      averagePower: 98,
      cadence: 45,
      cadenceKind: 'bike',
      aerobicEffect: 3.9,
      bodyBattery: -9,
    },
    {
      id: '2',
      name: '西城区-训练',
      type: 'running',
      when: '2026-12-11 07:10:00',
      location: null,
      distanceMeters: 3963,
      durationSeconds: 1858,
      movingSeconds: 1847,
      averageSpeed: 2.13,
      calories: 265,
      averageHeartRate: 139,
      maxHeartRate: 176,
      elevationGain: 4,
      averagePower: 188,
      cadence: 138,
      cadenceKind: 'run',
      aerobicEffect: 3,
      bodyBattery: -6,
    },
  ] satisfies ActivityView[],
  errors: [],
}

function Preview() {
  const [dark, setDark] = useState(false)
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    document.body.toggleAttribute('data-ds-dark-theme', dark)
  }, [dark])
  const call: Call = async (endpoint, payload) => {
    await new Promise(resolve => setTimeout(resolve, 150))
    if (endpoint === 'save') {
      const key = (payload as { key?: string }).key ?? ''
      if (key.trim().length < 20) return { ok: false, error: { message: '请粘贴完整的 Personal API Key，一行，不要带空格。' } }
      return { ok: true, value: connected }
    }
    if (endpoint === 'clear') {
      return { ok: true, value: { region: 'cn', baseUrl: connected.baseUrl, configured: false, message: '已清除本机 Key。' } }
    }
    if (endpoint === 'cached') return { ok: true, value: { ...today, savedAt: '2026-12-13T10:00:00.000Z' } }
    if (endpoint === 'today') return { ok: true, value: { ...today, savedAt: new Date().toISOString() } }
    if (endpoint === 'status') return { ok: true, value: connected }
    return { ok: true, value: { region: 'cn', baseUrl: connected.baseUrl, configured: false, message: '还没有配置中国区 Personal API Key。' } }
  }
  return (
    <div className={dark ? 'preview preview-dark' : 'preview'}>
      <div className="preview-bar">
        <button type="button" onClick={() => setDark(value => !value)}>{dark ? '浅色' : '深色'}</button>
        <button type="button" onClick={() => setNarrow(value => !value)}>{narrow ? '宽屏' : '窄屏'}</button>
      </div>
      <div className={narrow ? 'preview-frame preview-narrow' : 'preview-frame'}>
        <GarminPage call={call} />
        <section className="preview-settings">
          <h2>插件配置</h2>
          <ul>
            <GarminKeyCard call={call} />
          </ul>
        </section>
      </div>
    </div>
  )
}

ensureGarminStyle()
const previewStyle = document.createElement('style')
previewStyle.textContent = `
  html, body, #root { margin: 0; height: 100%; }
  .preview {
    --dsw-alias-label-primary: #1c1c1e;
    --dsw-alias-label-secondary: #5c5c66;
    --dsw-alias-label-tertiary: #8a8a94;
    --dsw-alias-bg-base: #f5f5f7;
    --dsw-alias-bg-layer-1: #fff;
    --dsw-alias-bg-layer-2: #f3f4f6;
    --dsw-alias-border-l2: rgba(0, 0, 0, 0.12);
    --dsw-alias-brand-primary: #4d6bfe;
    --dsw-alias-state-success-primary: #16803c;
    --dsw-alias-state-error-primary: #c2410c;
    min-height: 100%;
    background: var(--dsw-alias-bg-base);
    color: var(--dsw-alias-label-primary);
  }
  .preview-dark {
    --dsw-alias-label-primary: #f5f5f7;
    --dsw-alias-label-secondary: #c7c7cc;
    --dsw-alias-label-tertiary: #8e8e93;
    --dsw-alias-bg-base: #1c1c1e;
    --dsw-alias-bg-layer-1: #2c2c2e;
    --dsw-alias-bg-layer-2: #3a3a3c;
    --dsw-alias-border-l2: rgba(255, 255, 255, 0.12);
    --dsw-alias-brand-primary: #7c93ff;
  }
  .preview-bar { display: flex; gap: 8px; padding: 8px 12px; }
  .preview-frame { min-height: calc(100vh - 48px); }
  .preview-narrow { max-width: 390px; margin: 0 auto; box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l2); }
  .preview-settings { max-width: 760px; margin: 0 auto; padding: 0 24px 40px; }
  .preview-settings h2 { margin: 0 0 12px; font-size: 18px; font-weight: 600; }
  .preview-settings ul { list-style: none; display: flex; flex-direction: column; gap: 10px; margin: 0; padding: 0; }
`
document.head.appendChild(previewStyle)
createRoot(document.getElementById('root')!).render(<Preview />)

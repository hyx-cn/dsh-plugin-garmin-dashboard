import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { GarminKeyCard } from './key-card.tsx'
import { ensureGarminStyle, GarminPage, type Call } from './page.tsx'
import { addDays, heatStart, inclusiveDays } from '../host/dates.ts'
import type { ActivityView, DayPoint, HeatDay, StatusView, TodayView } from '../shared/view.ts'

const DATES = ['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']

function sampleHeat(): HeatDay[] {
  const end = '2026-12-19'
  const start = heatStart(end)
  return Array.from({ length: inclusiveDays(start, end) }, (_, index) => {
    const quiet = index % 11 === 0
    const date = addDays(start, index)
    const steps = quiet ? 0 : [900, 2200, 6400, 15400, 4800, 800, 300][index % 7] ?? 0
    const activities = date === '2026-12-18' || date === '2026-12-17' ? 1 : quiet ? 0 : index % 9 === 4 ? 2 : index % 4 === 0 ? 1 : 0
    return { date, steps, calories: quiet ? 80 : Math.round(steps / 12), activities }
  })
}

function week(values: number[]): DayPoint[] {
  return DATES.map((date, index) => ({ date, value: values[index] ?? null }))
}

const connected: StatusView = {
  region: 'cn',
  baseUrl: 'https://personal.connectapi.garmin.cn',
  timeZone: 'Asia/Shanghai',
  configured: true,
  keySource: 'file',
  keyFile: '~/.dsh/garmin-personal-api-key',
  readableByOthers: false,
  token: 'ok',
  expiresAt: '2026-12-20T02:00:00.000Z',
}

const today: TodayView = {
  date: '2026-12-19',
  steps: 6751,
  stepGoal: 5380,
  distanceMeters: 5070,
  calories: 1361,
  intensityMinutes: 86,
  intensityGoal: 150,
  restingHeartRate: 61,
  minHeartRate: 59,
  maxHeartRate: 151,
  stress: 33,
  stressRestSeconds: 6 * 3600 + 20 * 60,
  stressLowSeconds: 1 * 3600 + 41 * 60,
  stressMediumSeconds: 2 * 3600 + 23 * 60,
  stressHighSeconds: 29 * 60,
  sleepSeconds: 7 * 3600 + 27 * 60,
  sleepScore: 88,
  sleepStart: '23:23',
  sleepEnd: '06:51',
  deepSleepSeconds: 1 * 3600 + 47 * 60,
  lightSleepSeconds: 3 * 3600 + 55 * 60,
  remSleepSeconds: 1 * 3600 + 45 * 60,
  awakeSleepSeconds: 60,
  bodyBattery: 46,
  bodyBatteryCharged: 38,
  bodyBatteryDrained: 54,
  respiration: 14.2,
  respirationMin: 12.4,
  respirationMax: 17.1,
  pulseOx: 96,
  pulseOxMin: 92,
  hrv: 41,
  hrvWeeklyAvg: 39,
  hrvStatus: 'BALANCED',
  heat: sampleHeat(),
  series: {
    steps: week([4200, 6100, 2800, 5400, 3900, 980, 1090]),
    sleep: week([25920, 23040, 29160, 27000, 24480, 25560, 26940]),
    restingHeartRate: week([58, 60, 57, 61, 59, 64, 62]),
    stress: week([22, 31, 18, 27, 35, 26, 29]),
    bodyBattery: week([72, 55, 81, 64, 40, 38, 46]),
    respiration: week([13.4, 14.1, 13.8, 15.2, 14.6, 14, 14.2]),
    pulseOx: week([97, 96, 98, 97, 95, 96, 96]),
    hrv: week([36, 38, 35, 40, 37, 42, 41]),
  },
  activities: [
    {
      id: '1',
      name: '海淀区',
      type: 'cycling',
      when: '2026-12-18 18:20:00',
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
      name: '朝阳区',
      type: 'running',
      when: '2026-12-17 07:10:00',
      location: '朝阳区',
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

function statusFor(region: 'cn' | 'global', configured = true): StatusView {
  return {
    ...connected,
    region,
    baseUrl: region === 'global' ? 'https://personal.connectapi.garmin.com' : connected.baseUrl,
    timeZone: region === 'global' ? (Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC') : 'Asia/Shanghai',
    configured,
  }
}

function Preview() {
  const [dark, setDark] = useState(false)
  const [narrow, setNarrow] = useState(false)
  const current = useRef({ region: 'cn' as 'cn' | 'global', configured: true })
  useEffect(() => {
    document.body.toggleAttribute('data-ds-dark-theme', dark)
  }, [dark])
  const call: Call = async (endpoint, payload) => {
    await new Promise(resolve => setTimeout(resolve, 150))
    if (endpoint === 'save') {
      const key = (payload as { key?: string }).key ?? ''
      const region = (payload as { region?: string }).region === 'global' ? 'global' : 'cn'
      if (key.trim().length < 20) return { ok: false, error: { message: '请粘贴完整的 Personal API Key，一行，不要带空格。' } }
      current.current.region = region
      current.current.configured = true
      return { ok: true, value: statusFor(region) }
    }
    if (endpoint === 'clear') {
      current.current.configured = false
      return { ok: true, value: { ...statusFor(current.current.region, false), message: '已清除本机 Key。' } }
    }
    if (endpoint === 'cached') return { ok: true, value: { ...today, savedAt: '2026-12-19T10:00:00.000Z' } }
    if (endpoint === 'today') return { ok: true, value: { ...today, savedAt: new Date().toISOString() } }
    if (endpoint === 'status') return { ok: true, value: current.current.configured ? statusFor(current.current.region) : { ...statusFor(current.current.region, false), message: '还没有配置 Personal API Key。' } }
    return { ok: true, value: { ...statusFor('cn', false), message: '还没有配置 Personal API Key。' } }
  }
  return (
    <div className={dark ? 'preview preview-dark' : 'preview'}>
      <div className="preview-bar">
        <button type="button" onClick={() => setDark(value => !value)}>{dark ? '浅色' : '深色'}</button>
        <button type="button" onClick={() => setNarrow(value => !value)}>{narrow ? '宽屏' : '窄屏'}</button>
      </div>
      <div className={narrow ? 'preview-frame preview-narrow' : 'preview-frame'}>
        <GarminPage call={call} analyze={async () => {}} />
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
    --dsw-alias-bg-base: #eef3f4;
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
    --dsw-alias-bg-base: #16181c;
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

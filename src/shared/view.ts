export interface StatusView {
  region: 'cn' | 'global'
  baseUrl: string
  timeZone: string
  configured: boolean
  keySource?: 'env' | 'file'
  keyFile?: string
  readableByOthers?: boolean
  token?: 'ok' | 'failed'
  expiresAt?: string
  message?: string
  note?: string
  warning?: string
}

export interface ActivityView {
  id: string
  name: string
  type: string
  when: string
  location: string | null
  distanceMeters: number | null
  durationSeconds: number | null
  movingSeconds: number | null
  averageSpeed: number | null
  calories: number | null
  averageHeartRate: number | null
  maxHeartRate: number | null
  elevationGain: number | null
  averagePower: number | null
  cadence: number | null
  cadenceKind: 'run' | 'bike' | null
  aerobicEffect: number | null
  bodyBattery: number | null
}

export interface DayPoint {
  date: string
  value: number | null
}

export interface HeatDay {
  date: string
  steps: number | null
  calories: number | null
  activities: number | null
}

export interface TodayView {
  date: string
  steps: number | null
  stepGoal: number | null
  distanceMeters: number | null
  calories: number | null
  intensityMinutes: number | null
  intensityGoal: number | null
  restingHeartRate: number | null
  minHeartRate: number | null
  maxHeartRate: number | null
  stress: number | null
  stressRestSeconds: number | null
  stressLowSeconds: number | null
  stressMediumSeconds: number | null
  stressHighSeconds: number | null
  sleepSeconds: number | null
  sleepScore: number | null
  sleepStart: string | null
  sleepEnd: string | null
  deepSleepSeconds: number | null
  lightSleepSeconds: number | null
  remSleepSeconds: number | null
  awakeSleepSeconds: number | null
  bodyBattery: number | null
  bodyBatteryCharged: number | null
  bodyBatteryDrained: number | null
  respiration: number | null
  respirationMin: number | null
  respirationMax: number | null
  pulseOx: number | null
  pulseOxMin: number | null
  hrv: number | null
  hrvWeeklyAvg: number | null
  hrvStatus: string | null
  heat: HeatDay[]
  series: {
    steps: DayPoint[]
    sleep: DayPoint[]
    restingHeartRate: DayPoint[]
    stress: DayPoint[]
    bodyBattery: DayPoint[]
    respiration: DayPoint[]
    pulseOx: DayPoint[]
    hrv: DayPoint[]
  }
  activities: ActivityView[]
  errors: string[]
  savedAt?: string
}

export interface CacheMiss {
  cached: false
}

export function hasDashboardContent(view: TodayView): boolean {
  return view.steps != null
    || view.sleepSeconds != null
    || view.restingHeartRate != null
    || view.stress != null
    || view.bodyBattery != null
    || view.pulseOx != null
    || view.hrv != null
    || view.activities.length > 0
}

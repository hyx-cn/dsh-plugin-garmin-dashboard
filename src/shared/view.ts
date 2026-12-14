export interface StatusView {
  region: 'cn'
  baseUrl: string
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
  calories: number | null
  restingHeartRate: number | null
  minHeartRate: number | null
  maxHeartRate: number | null
  stress: number | null
  sleepSeconds: number | null
  sleepScore: number | null
  bodyBattery: number | null
  respiration: number | null
  pulseOx: number | null
  heat: HeatDay[]
  series: {
    steps: DayPoint[]
    sleep: DayPoint[]
    restingHeartRate: DayPoint[]
    stress: DayPoint[]
    bodyBattery: DayPoint[]
    respiration: DayPoint[]
    pulseOx: DayPoint[]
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
    || view.activities.length > 0
}

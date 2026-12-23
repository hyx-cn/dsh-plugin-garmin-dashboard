export type GarminRegion = 'cn' | 'global'

export interface RegionInfo {
  id: GarminRegion
  label: string
  baseUrl: string
  keyPage: string
  connectHost: string
  apiHost: string
}

export const REGIONS: Record<GarminRegion, RegionInfo> = {
  cn: {
    id: 'cn',
    label: '中国区',
    baseUrl: 'https://personal.connectapi.garmin.cn',
    keyPage: 'https://connect.garmin.cn/app/settings/personalApiToken',
    connectHost: 'connect.garmin.cn',
    apiHost: 'personal.connectapi.garmin.cn',
  },
  global: {
    id: 'global',
    label: '国际区',
    baseUrl: 'https://personal.connectapi.garmin.com',
    keyPage: 'https://connect.garmin.com/app/settings/personalApiToken',
    connectHost: 'connect.garmin.com',
    apiHost: 'personal.connectapi.garmin.com',
  },
}

export const OFFICIAL_BASE_URLS = [REGIONS.cn.baseUrl, REGIONS.global.baseUrl] as const

export function isRegion(value: unknown): value is GarminRegion {
  return value === 'cn' || value === 'global'
}

export function regionInfo(region: GarminRegion): RegionInfo {
  return REGIONS[region]
}

export function regionFromBaseUrl(baseUrl: string): GarminRegion | undefined {
  if (baseUrl === REGIONS.cn.baseUrl) return 'cn'
  if (baseUrl === REGIONS.global.baseUrl) return 'global'
  return undefined
}

export function timeZoneFor(region: GarminRegion): string {
  if (region === 'cn') return 'Asia/Shanghai'
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

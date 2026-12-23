import { clearKey, createClient, GarminError, loadKey, loadRegion, saveKey, type GarminRegion, type KeyMaterial } from './client.ts'
import type { GarminApi } from './index.ts'
import { redact } from './redact.ts'
import { loadToday } from './snapshot.ts'
import { clearDashboard, readDashboard, writeDashboard } from './store.ts'
import { calendarDate } from './dates.ts'
import { isRegion, regionInfo, timeZoneFor } from '../shared/region.ts'
import type { CacheMiss, StatusView, TodayView } from '../shared/view.ts'

export interface PageDeps {
  home?: string
  env?: NodeJS.ProcessEnv
  now?: () => Date
  signal?: AbortSignal
  loadKey?: (home?: string, env?: NodeJS.ProcessEnv) => Promise<KeyMaterial>
  loadRegion?: (home?: string, env?: NodeJS.ProcessEnv) => Promise<{ region: GarminRegion }>
  saveKey?: (key: string, home?: string, region?: GarminRegion) => Promise<void>
  clearKey?: (home?: string) => Promise<void>
  createClient?: (material: KeyMaterial, home?: string) => Pick<GarminApi, 'status' | 'getJson'>
}

export type PageResult = {
  ok: true
  value: StatusView | TodayView | CacheMiss
} | {
  ok: false
  error: { code: string, message: string, details: Record<string, never> }
}

export async function describeConnection(deps: PageDeps = {}): Promise<StatusView> {
  const home = deps.home
  const env = deps.env ?? process.env
  const readKey = deps.loadKey ?? loadKey
  const readRegion = deps.loadRegion ?? loadRegion
  const open = deps.createClient ?? createClient
  let region: GarminRegion = 'cn'
  try {
    region = (await readRegion(home, env)).region
  } catch (error) {
    return {
      region: 'cn',
      baseUrl: regionInfo('cn').baseUrl,
      timeZone: timeZoneFor('cn'),
      configured: false,
      message: error instanceof Error ? error.message : '区域配置无效',
    }
  }
  const base = {
    region,
    baseUrl: regionInfo(region).baseUrl,
    timeZone: timeZoneFor(region),
  }
  let material: KeyMaterial
  try {
    material = await readKey(home, env)
  } catch (error) {
    return {
      ...base,
      configured: false,
      message: error instanceof Error ? error.message : '还没有配置 Key',
    }
  }
  const view: StatusView = {
    ...base,
    configured: true,
    keySource: material.source,
    ...(material.filePath ? { keyFile: material.filePath } : {}),
    readableByOthers: material.readableByOthers,
    ...(material.source === 'env' ? { note: '当前使用环境变量 GARMIN_PERSONAL_API_KEY。写入文件的 Key 不会参与请求。' } : {}),
    ...(material.readableByOthers ? { warning: 'Key 文件对同组或其他用户可读，请改成权限 600。' } : {}),
  }
  try {
    const status = await open({ ...material, region: material.region ?? region }, home).status(deps.signal)
    return { ...view, token: 'ok', expiresAt: status.expiresAt }
  } catch (error) {
    return {
      ...view,
      token: 'failed',
      message: error instanceof Error ? error.message : '连接失败',
    }
  }
}

export async function handleGarmin(endpoint: string, payload: unknown, deps: PageDeps = {}): Promise<PageResult> {
  const secret = endpoint === 'save' && payload && typeof payload === 'object' && typeof (payload as { key?: unknown }).key === 'string'
    ? (payload as { key: string }).key
    : undefined
  try {
    if (endpoint === 'status') return { ok: true, value: await describeConnection(deps) }
    if (endpoint === 'save') {
      const body = payload && typeof payload === 'object' ? payload as { key?: unknown, region?: unknown } : null
      const key = body?.key
      if (typeof key !== 'string') return fail('请粘贴 Personal API Key', secret)
      if (body?.region != null && !isRegion(body.region)) return fail('请选择中国区或国际区', secret)
      const region = isRegion(body?.region) ? body.region : (await (deps.loadRegion ?? loadRegion)(deps.home, deps.env ?? process.env)).region
      await (deps.saveKey ?? saveKey)(key, deps.home, region)
      const status = await describeConnection(deps)
      if (status.keySource === 'env') status.message = 'Key 已写入文件。当前仍使用环境变量 GARMIN_PERSONAL_API_KEY。'
      else if (status.token === 'ok') status.message = '已保存，连接正常。'
      else if (status.configured && !status.message) status.message = '已保存，但连接失败。'
      return { ok: true, value: status }
    }
    if (endpoint === 'clear') {
      await (deps.clearKey ?? clearKey)(deps.home)
      await clearDashboard(deps.home)
      const status = await describeConnection(deps)
      status.message = status.keySource === 'env' ? '已删除本机 Key 文件。环境变量里的 Key 还在。' : '已清除本机 Key。'
      return { ok: true, value: status }
    }
    if (endpoint === 'cached') {
      const cached = await readDashboard(deps.home)
      if (!cached) return { ok: true, value: { cached: false } }
      return { ok: true, value: { ...cached.view, savedAt: cached.savedAt } }
    }
    if (endpoint === 'today') {
      const today = await loadDashboard(deps)
      const savedAt = (deps.now?.() ?? new Date()).toISOString()
      await writeDashboard(today, deps.home, savedAt)
      return { ok: true, value: { ...today, savedAt } }
    }
    return fail(`未知接口 ${endpoint}`, secret)
  } catch (error) {
    const message = error instanceof GarminError || error instanceof Error ? error.message : '请求失败'
    const code = error instanceof GarminError ? error.code : 'internal'
    return fail(message, secret, code === 'BAD_KEY' || code === 'BAD_REGION' ? 'bad-request' : 'internal')
  }
}

async function loadDashboard(deps: PageDeps): Promise<TodayView> {
  const home = deps.home
  const env = deps.env ?? process.env
  const material = await (deps.loadKey ?? loadKey)(home, env)
  const region = material.region ?? (await (deps.loadRegion ?? loadRegion)(home, env)).region
  const client = (deps.createClient ?? createClient)({ ...material, region }, home)
  const today = calendarDate(deps.now?.() ?? new Date(), timeZoneFor(region))
  return loadToday(client, today)
}

function fail(message: string, secret?: string, code = 'bad-request'): PageResult {
  return { ok: false, error: { code, message: redact(message, secret), details: {} } }
}

import { createHash } from 'node:crypto'
import { chmod, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { isRegion, OFFICIAL_BASE_URLS, regionFromBaseUrl, regionInfo, type GarminRegion } from '../shared/region.ts'
import { redact } from './redact.ts'

export const BASE_URL = regionInfo('cn').baseUrl
export const GLOBAL_BASE_URL = regionInfo('global').baseUrl
export const TOKEN_PATH = '/personalapitoken-service/personal-api/personal-api-key/token'
export type { GarminRegion }
const REFRESH_WINDOW_MS = 60 * 60 * 1000
const TIMEOUT_MS = 30_000
const MAX_JSON_BYTES = 8 * 1024 * 1024
const MAX_FILE_BYTES = 32 * 1024 * 1024

export class GarminError extends Error {
  readonly code: string
  readonly status?: number

  constructor(code: string, message: string, status?: number) {
    super(message)
    this.name = 'GarminError'
    this.code = code
    this.status = status
  }
}

export interface Token {
  accessToken: string
  expiresAt: number
}

export interface KeyMaterial {
  key: string
  source: 'env' | 'file'
  filePath?: string
  readableByOthers: boolean
  region: GarminRegion
}

export interface RegionMaterial {
  region: GarminRegion
  source: 'env' | 'file' | 'default'
}

interface CacheFile {
  fingerprint: string
  accessToken: string
  expiresAt: number
}

export interface ClientOptions {
  apiKey: string
  cachePath: string
  fetch?: typeof fetch
  now?: () => number
  baseUrl?: string
  region?: GarminRegion
}

export function dshHome(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.DSH_HOME?.trim()
  if (configured) return configured
  return path.join(env.HOME || '', '.dsh')
}

export function keyFilePath(home = dshHome()): string {
  return path.join(home, 'garmin-personal-api-key')
}

export function regionFilePath(home = dshHome()): string {
  return path.join(home, 'garmin-personal-api-region')
}

export function tokenCachePath(home = dshHome()): string {
  return path.join(home, 'garmin-personal-api-token.json')
}

export function activityDir(home = dshHome()): string {
  return path.join(home, 'garmin-activities')
}

export async function loadRegion(home = dshHome(), env: NodeJS.ProcessEnv = process.env): Promise<RegionMaterial> {
  const fromEnv = env.GARMIN_PERSONAL_API_REGION?.trim()
  if (fromEnv) {
    if (!isRegion(fromEnv)) {
      throw new GarminError('BAD_REGION', 'GARMIN_PERSONAL_API_REGION 只能是 cn 或 global。')
    }
    return { region: fromEnv, source: 'env' }
  }
  const filePath = regionFilePath(home)
  let text: string
  try {
    text = await readFile(filePath, 'utf8')
  } catch (error) {
    if (isEnoent(error)) return { region: 'cn', source: 'default' }
    throw new GarminError('KEY_READ_FAILED', `读不到区域文件 ${filePath}`)
  }
  const region = text.trim()
  if (!isRegion(region)) {
    throw new GarminError('BAD_REGION', `区域文件只能写 cn 或 global：${filePath}`)
  }
  return { region, source: 'file' }
}

export async function saveRegion(region: GarminRegion, home = dshHome()): Promise<void> {
  if (!isRegion(region)) throw new GarminError('BAD_REGION', '请选择中国区或国际区。')
  const filePath = regionFilePath(home)
  await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 })
  await writeFile(filePath, `${region}\n`, { mode: 0o600 })
  await chmod(filePath, 0o600)
  await rm(tokenCachePath(home), { force: true })
}

export async function loadKey(home = dshHome(), env: NodeJS.ProcessEnv = process.env): Promise<KeyMaterial> {
  const region = (await loadRegion(home, env)).region
  const fromEnv = env.GARMIN_PERSONAL_API_KEY?.trim()
  if (fromEnv) return { key: fromEnv, source: 'env', readableByOthers: false, region }
  const filePath = keyFilePath(home)
  let text: string
  try {
    text = await readFile(filePath, 'utf8')
  } catch (error) {
    if (isEnoent(error)) {
      throw new GarminError(
        'MISSING_KEY',
        `还没有配置 Personal API Key。打开插件页里的「佳明仪表盘」，在说明下面选择区域并填写，或把 Key 写进 ${filePath}。不要把 Key 发到对话里。`,
      )
    }
    throw new GarminError('KEY_READ_FAILED', `读不到 Key 文件 ${filePath}`)
  }
  const key = text.trim()
  if (!key) {
    throw new GarminError('MISSING_KEY', `Key 文件是空的：${filePath}`)
  }
  const info = await stat(filePath)
  return {
    key,
    source: 'file',
    filePath,
    readableByOthers: (info.mode & 0o077) !== 0,
    region,
  }
}

export async function saveKey(key: string, home = dshHome(), region?: GarminRegion): Promise<void> {
  const trimmed = key.trim()
  if (trimmed.length < 20 || trimmed.length > 4096 || /\s/.test(trimmed)) {
    throw new GarminError('BAD_KEY', '请粘贴完整的 Personal API Key，一行，不要带空格。')
  }
  const nextRegion = region ?? (await loadRegion(home)).region
  const filePath = keyFilePath(home)
  await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 })
  await writeFile(filePath, `${trimmed}\n`, { mode: 0o600 })
  await chmod(filePath, 0o600)
  await saveRegion(nextRegion, home)
}

export async function clearKey(home = dshHome()): Promise<void> {
  await rm(keyFilePath(home), { force: true })
  await rm(tokenCachePath(home), { force: true })
}

export function createClient(material: KeyMaterial, home = dshHome()): GarminClient {
  const region = material.region ?? 'cn'
  return new GarminClient({
    apiKey: material.key,
    cachePath: tokenCachePath(home),
    baseUrl: regionInfo(region).baseUrl,
    region,
  })
}

export class GarminClient {
  private readonly apiKey: string
  private readonly cachePath: string
  private readonly fetchImpl: typeof fetch
  private readonly now: () => number
  private readonly baseUrl: string
  private readonly region: GarminRegion
  private memory: Token | undefined
  private inflight: Promise<Token> | undefined

  constructor(options: ClientOptions) {
    if (!options.apiKey.trim()) throw new GarminError('MISSING_KEY', 'API Key 是空的')
    this.apiKey = options.apiKey.trim()
    this.cachePath = options.cachePath
    this.fetchImpl = options.fetch ?? fetch
    this.now = options.now ?? Date.now
    this.baseUrl = (options.baseUrl ?? BASE_URL).replace(/\/$/, '')
    const region = options.region ?? regionFromBaseUrl(this.baseUrl)
    if (!region || !OFFICIAL_BASE_URLS.includes(this.baseUrl as typeof OFFICIAL_BASE_URLS[number])) {
      throw new GarminError('BAD_REGION', '这个插件只请求官方 Personal API：personal.connectapi.garmin.cn 或 personal.connectapi.garmin.com')
    }
    if (regionInfo(region).baseUrl !== this.baseUrl) {
      throw new GarminError('BAD_REGION', '区域和 Personal API 地址不一致')
    }
    this.region = region
  }

  async status(signal?: AbortSignal): Promise<{ expiresAt: string }> {
    const token = await this.token(false, signal)
    return { expiresAt: new Date(token.expiresAt).toISOString() }
  }

  async getJson(path: string, query: Record<string, string> | undefined, signal?: AbortSignal): Promise<unknown> {
    const response = await this.send('GET', path, query, 'application/json', signal, true)
    if (response.status === 204) return null
    const bytes = await readCapped(response, MAX_JSON_BYTES, 'JSON 响应')
    if (bytes.byteLength === 0) return null
    try {
      return JSON.parse(new TextDecoder().decode(bytes)) as unknown
    } catch {
      throw new GarminError('BAD_RESPONSE', '佳明返回的不是 JSON', response.status)
    }
  }

  async downloadActivity(activityId: string, directory: string, signal?: AbortSignal): Promise<{ path: string, bytes: number }> {
    if (!/^[1-9]\d{0,19}$/.test(activityId)) {
      throw new GarminError('BAD_ACTIVITY', '活动 ID 要是正整数')
    }
    const response = await this.send(
      'GET',
      `/download-service/files/activity/${activityId}`,
      undefined,
      'application/zip, application/octet-stream',
      signal,
      true,
    )
    const bytes = await readCapped(response, MAX_FILE_BYTES, '活动文件')
    if (bytes.byteLength < 2 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
      throw new GarminError('BAD_FILE', '下载到的不是活动压缩包')
    }
    await mkdir(directory, { recursive: true, mode: 0o700 })
    const filePath = path.join(directory, `${activityId}.zip`)
    await writeFile(filePath, bytes, { mode: 0o600 })
    await chmod(filePath, 0o600)
    return { path: filePath, bytes: bytes.byteLength }
  }

  private async token(force: boolean, signal?: AbortSignal): Promise<Token> {
    if (!force) {
      const cached = this.fresh(this.memory) ?? this.fresh(await this.readCache())
      if (cached) {
        this.memory = cached
        return cached
      }
    } else {
      this.memory = undefined
    }
    if (!this.inflight) {
      this.inflight = this.exchange(signal).finally(() => {
        this.inflight = undefined
      })
    }
    const token = await this.inflight
    this.memory = token
    return token
  }

  private fresh(token: Token | undefined): Token | undefined {
    if (!token) return undefined
    if (token.expiresAt - this.now() > REFRESH_WINDOW_MS) return token
    return undefined
  }

  private async exchange(signal?: AbortSignal): Promise<Token> {
    let response: Response
    try {
      response = await this.fetchImpl(this.baseUrl + TOKEN_PATH, {
        method: 'POST',
        redirect: 'error',
        signal: withTimeout(signal),
        headers: {
          Accept: '*/*',
          Authorization: `ApiKey ${this.apiKey}`,
        },
      })
    } catch (error) {
      throw transportError(error, this.apiKey)
    }
    if (!response.ok) {
      throw httpError('POST', response.status, '换取访问令牌失败', this.region)
    }
    const accessToken = (await response.text()).trim()
    if (!accessToken || accessToken.length > 8192) {
      throw new GarminError('BAD_TOKEN', '令牌响应是空的或长得不像 JWT')
    }
    let token: Token
    try {
      token = { accessToken, expiresAt: jwtExpiresAtMs(accessToken) }
    } catch (error) {
      throw new GarminError('BAD_TOKEN', redact(error instanceof Error ? error.message : '令牌响应不是带 exp 的 JWT', this.apiKey))
    }
    await this.writeCache(token)
    return token
  }

  private async send(
    method: 'GET',
    requestPath: string,
    query: Record<string, string> | undefined,
    accept: string,
    signal: AbortSignal | undefined,
    retry: boolean,
  ): Promise<Response> {
    const url = endpointUrl(this.baseUrl, requestPath, query)
    const current = await this.token(false, signal)
    let response: Response
    try {
      response = await this.fetchImpl(url, {
        method,
        redirect: 'error',
        signal: withTimeout(signal),
        headers: {
          Accept: accept,
          Authorization: `Bearer ${current.accessToken}`,
        },
      })
    } catch (error) {
      throw transportError(error, this.apiKey)
    }
    if (response.status === 401 && retry) {
      await this.token(true, signal)
      return this.send(method, requestPath, query, accept, signal, false)
    }
    if (!response.ok) throw httpError(method, response.status, '读取佳明数据失败', this.region)
    return response
  }

  private async readCache(): Promise<Token | undefined> {
    let text: string
    try {
      text = await readFile(this.cachePath, 'utf8')
    } catch (error) {
      if (isEnoent(error)) return undefined
      return undefined
    }
    try {
      const parsed = JSON.parse(text) as Partial<CacheFile>
      if (parsed.fingerprint !== fingerprint(this.baseUrl, this.apiKey)) return undefined
      if (typeof parsed.accessToken !== 'string' || typeof parsed.expiresAt !== 'number') return undefined
      return { accessToken: parsed.accessToken, expiresAt: parsed.expiresAt }
    } catch {
      return undefined
    }
  }

  private async writeCache(token: Token): Promise<void> {
    const body: CacheFile = {
      fingerprint: fingerprint(this.baseUrl, this.apiKey),
      accessToken: token.accessToken,
      expiresAt: token.expiresAt,
    }
    try {
      await mkdir(path.dirname(this.cachePath), { recursive: true, mode: 0o700 })
      await writeFile(this.cachePath, JSON.stringify(body), { mode: 0o600 })
      await chmod(this.cachePath, 0o600)
    } catch {
      // 缓存写失败不影响这一次查询，下次会重新换令牌。
    }
  }
}

export function jwtExpiresAtMs(accessToken: string): number {
  const part = accessToken.split('.')[1]
  if (!part) throw new Error('令牌响应不是带 exp 的 JWT')
  let payload: { exp?: unknown }
  try {
    payload = JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as { exp?: unknown }
  } catch {
    throw new Error('令牌响应不是带 exp 的 JWT')
  }
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
    throw new Error('令牌响应不是带 exp 的 JWT')
  }
  return payload.exp * 1000
}

export function endpointUrl(baseUrl: string, requestPath: string, query?: Record<string, string>): string {
  if (!requestPath.startsWith('/') || requestPath.includes('..') || requestPath.includes('\\') || requestPath.includes('?') || requestPath.includes('://')) {
    throw new GarminError('BAD_PATH', '请求路径不在 Personal API 范围内')
  }
  const url = new URL(requestPath, baseUrl)
  if (url.origin !== baseUrl) throw new GarminError('BAD_PATH', '请求被拒绝：目标不是当前区域的 Personal API')
  if (query) {
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value)
  }
  return url.toString()
}

function fingerprint(baseUrl: string, apiKey: string): string {
  return createHash('sha256').update(`${baseUrl}\0${apiKey}`).digest('hex')
}

function withTimeout(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(TIMEOUT_MS)
  if (!signal) return timeout
  return AbortSignal.any([signal, timeout])
}

async function readCapped(response: Response, maxBytes: number, label: string): Promise<Uint8Array> {
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new GarminError('TOO_LARGE', `${label}超过 ${Math.floor(maxBytes / (1024 * 1024))}MB，已中止`)
  }
  if (!response.body) return new Uint8Array()
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      throw new GarminError('TOO_LARGE', `${label}超过 ${Math.floor(maxBytes / (1024 * 1024))}MB，已中止`)
    }
    chunks.push(value)
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out
}

function httpError(method: string, status: number, fallback: string, region: GarminRegion): GarminError {
  if (status === 401 || status === 403) {
    return new GarminError(
      'REJECTED',
      `佳明拒绝了这把 Key。确认它是在 ${regionInfo(region).connectHost} 生成的，状态是 Active，而且没有过期。`,
      status,
    )
  }
  if (status === 404) return new GarminError('NOT_FOUND', '佳明没有这条记录。日期或活动 ID 可能没有数据。', status)
  if (status === 429) return new GarminError('RATE_LIMIT', '请求太频繁，等一会儿再查。', status)
  if (status === 526) return new GarminError('UPSTREAM', '令牌或数据服务暂时不可用（HTTP 526）。', status)
  return new GarminError('HTTP', `${fallback}（HTTP ${status} ${method}）`, status)
}

function transportError(error: unknown, secret: string): GarminError {
  if (error instanceof GarminError) return error
  const raw = error instanceof Error ? error.message : String(error)
  const message = redact(raw, secret)
  if (/redirect/i.test(message)) {
    return new GarminError('REDIRECT', '佳明重定向了请求，已拒绝继续，避免把令牌发到别的地址。')
  }
  return new GarminError('NETWORK', `连接佳明失败：${message}`)
}

function isEnoent(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')
}

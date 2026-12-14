import { handleGarmin, type PageDeps } from './page.ts'

export const CHANNEL = '/garmin'

export interface Incoming {
  method?: string
  url?: string
  headers: { host?: string | string[] }
  socket?: { remoteAddress?: string }
  on(event: 'data', listener: (chunk: Buffer) => void): void
  on(event: 'end', listener: () => void): void
  on(event: 'error', listener: (error: Error) => void): void
  on(event: 'close', listener: () => void): void
  on(event: 'aborted', listener: () => void): void
  destroy(): void
}

export interface Outgoing {
  writeHead(status: number, headers: Record<string, string>): void
  end(body?: string): void
}

interface WebServer {
  register(route: {
    kind: 'prefix'
    path: string
    handler: (req: Incoming, res: Outgoing) => void | Promise<void>
  }): () => void
}

const ENDPOINT = /^[A-Za-z0-9_$.-]+$/

export function endpointOf(url: string | undefined, channel = CHANNEL): string | undefined {
  const pathname = new URL(url ?? '/', 'http://127.0.0.1').pathname
  const prefix = `${channel}/`
  if (!pathname.startsWith(prefix)) return undefined
  const endpoint = pathname.slice(prefix.length)
  if (!ENDPOINT.test(endpoint)) return undefined
  return endpoint
}

export function isLocal(req: Incoming): boolean {
  const address = req.socket?.remoteAddress ?? ''
  if (address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1') return true
  const raw = req.headers.host
  const host = Array.isArray(raw) ? raw[0] : raw
  if (!host) return false
  const hostname = host.replace(/:\d+$/, '')
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]'
}

export function installGarminRoute(webServer: WebServer, deps: PageDeps = {}, logger?: { warn?(message: string): void }): () => void {
  return webServer.register({
    kind: 'prefix',
    path: CHANNEL,
    handler: async (req, res) => {
      if (!isLocal(req)) {
        sendJson(res, 403, { error: 'forbidden' })
        return
      }
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'method' })
        return
      }
      const endpoint = endpointOf(req.url)
      if (!endpoint) {
        sendJson(res, 404, { error: 'not found' })
        return
      }
      let body: unknown
      try {
        body = await readJson(req)
      } catch (error) {
        const tooLarge = error instanceof Error && error.message === 'body too large'
        sendJson(res, 400, { error: tooLarge ? '请求太大' : 'body is not JSON' })
        return
      }
      const message = body as { type?: unknown, rpcId?: unknown, method?: unknown, payload?: unknown }
      const rpcId = typeof message?.rpcId === 'string' ? message.rpcId : 'invalid-request'
      if (message?.type !== 'client-request' || message.method !== endpoint) {
        sendJson(res, 200, {
          type: 'server-response',
          rpcId,
          result: { ok: false, error: { code: 'bad-request', message: 'invalid client-request message', details: {} } },
        })
        return
      }
      try {
        const result = await handleGarmin(endpoint, message.payload, deps)
        sendJson(res, 200, { type: 'server-response', rpcId, result })
      } catch (error) {
        const text = error instanceof Error ? error.message : '请求失败'
        logger?.warn?.(`garmin-personal: ${text}`)
        sendJson(res, 200, {
          type: 'server-response',
          rpcId,
          result: { ok: false, error: { code: 'internal', message: '请求失败', details: {} } },
        })
      }
    },
  })
}

async function readJson(req: Incoming, limit = 64_000): Promise<unknown> {
  const text = await new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    let settled = false
    const ok = (value: string) => {
      if (settled) return
      settled = true
      resolve(value)
    }
    const fail = (error: Error) => {
      if (settled) return
      settled = true
      reject(error)
    }
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        req.destroy()
        fail(new Error('body too large'))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => ok(Buffer.concat(chunks).toString('utf8')))
    req.on('error', fail)
    req.on('aborted', () => fail(new Error('request aborted')))
    req.on('close', () => fail(new Error('request closed')))
  })
  return JSON.parse(text)
}

function sendJson(res: Outgoing, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': String(Buffer.byteLength(payload)),
  })
  res.end(payload)
}

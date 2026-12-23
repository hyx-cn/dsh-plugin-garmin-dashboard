import { handleGarmin, type PageDeps } from './page.ts'

export const CHANNEL = '/garmin'

export interface RpcConnection {
  rpc: {
    handle(
      channel: string,
      handler: (endpoint: string, payload: unknown) => Promise<unknown>,
      options?: { authority: 'loopback' | 'trusted-host' },
    ): (() => void | Promise<void>) | Promise<() => void | Promise<void>>
  }
}

export function installGarminChannel(
  connection: RpcConnection,
  deps: PageDeps = {},
  logger?: { warn?(message: string): void },
): () => void {
  const registered = connection.rpc.handle(CHANNEL, async (endpoint, payload) => {
    try {
      return await handleGarmin(endpoint, payload, deps)
    } catch (error) {
      const text = error instanceof Error ? error.message : '请求失败'
      logger?.warn?.(`garmin-personal: ${text}`)
      return { ok: false, error: { code: 'internal', message: '请求失败', details: {} } }
    }
  }, { authority: 'loopback' })

  // Cordis effect disposers are thenable: awaiting them unregisters the route.
  return () => {
    if (typeof registered === 'function') void registered()
  }
}

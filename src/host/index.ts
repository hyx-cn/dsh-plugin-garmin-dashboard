import { activityDir, createClient, loadKey, type KeyMaterial } from './client.ts'
import { describeConnection } from './page.ts'
import { installGarminRoute, type Incoming, type Outgoing } from './rpc.ts'
import { argsOf, ENDPOINTS, type Endpoint } from './catalog.ts'
import { compactForModel } from './compact.ts'
import { shanghaiDate } from './dates.ts'

interface TextBlock {
  type: 'text'
  text: string
}

interface ToolDefinition {
  name: string
  description: string
  parameters: Record<string, unknown>
  output: {
    schema: { type: 'string' }
    render: (args: unknown, value: unknown) => TextBlock[]
  }
  execute: (args: unknown, exec: { signal?: AbortSignal }) => Promise<unknown>
}

interface HostContext {
  tools: {
    register(definition: ToolDefinition): () => void
  }
  webServer: {
    register(route: {
      kind: 'prefix'
      path: string
      handler: (req: Incoming, res: Outgoing) => void | Promise<void>
    }): () => void
  }
  effect(execute: () => (() => void) | void): void
  logger?: {
    warn?(message: string): void
  }
}

export interface GarminApi {
  status(signal?: AbortSignal): Promise<{ expiresAt: string }>
  getJson(path: string, query: Record<string, string> | undefined, signal?: AbortSignal): Promise<unknown>
  downloadActivity(activityId: string, directory: string, signal?: AbortSignal): Promise<{ path: string, bytes: number }>
}

export interface Deps {
  home?: string
  env?: NodeJS.ProcessEnv
  now?: () => Date
  loadKey?: (home?: string, env?: NodeJS.ProcessEnv) => Promise<KeyMaterial>
  createClient?: (material: KeyMaterial, home?: string) => GarminApi
}

const textOutput = {
  schema: { type: 'string' as const },
  render: (_args: unknown, value: unknown): TextBlock[] => [{ type: 'text', text: String(value) }],
}

function present(value: unknown): string {
  if (value == null) return JSON.stringify({ empty: true })
  return JSON.stringify(compactForModel(value), null, 2)
}

export function registerTools(register: (definition: ToolDefinition) => void, deps: Deps = {}): void {
  const home = deps.home
  const env = deps.env ?? process.env
  const now = deps.now ?? (() => new Date())
  const readKey = deps.loadKey ?? loadKey
  const open = deps.createClient ?? createClient

  register({
    name: 'garmin_status',
    description: '检查中国区 Personal API Key 是否已配置，并向 personal.connectapi.garmin.cn 换取令牌。不返回 Key 或令牌。',
    parameters: {},
    output: textOutput,
    async execute(_args, exec) {
      const status = await describeConnection({
        home,
        env,
        loadKey: readKey,
        createClient: open,
        signal: exec.signal,
      })
      return JSON.stringify(status, null, 2)
    },
  })

  for (const endpoint of ENDPOINTS) {
    register(toolFor(endpoint, async () => open(await readKey(home, env), home), () => shanghaiDate(now()), () => activityDir(home)))
  }
}

function toolFor(
  endpoint: Endpoint,
  clientOf: () => Promise<GarminApi>,
  today: () => string,
  directory: () => string,
): ToolDefinition {
  return {
    name: endpoint.name,
    description: endpoint.description,
    parameters: endpoint.parameters,
    output: textOutput,
    async execute(args, exec) {
      const built = endpoint.build(argsOf(args), today())
      const client = await clientOf()
      if (built.download) {
        const saved = await client.downloadActivity(built.activityId!, directory(), exec.signal)
        return JSON.stringify(saved, null, 2)
      }
      return present(await client.getJson(built.path, built.query, exec.signal))
    },
  }
}

export const name = 'garmin-personal'
export const inject = ['tools', 'webServer'] as const

export function apply(ctx: HostContext): void {
  registerTools(definition => {
    ctx.tools.register(definition)
  })
  ctx.effect(() => installGarminRoute(ctx.webServer, {}, ctx.logger))
  void loadKey().then(material => {
    if (material.readableByOthers) {
      ctx.logger?.warn?.('garmin-personal: Key 文件对其他用户可读，请改成权限 600')
    }
  }).catch(() => {})
}

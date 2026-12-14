import { GarminKeyCard } from './key-card.tsx'
import { ensureGarminStyle, GarminPage, WatchIcon, type Call } from './page.tsx'
import type { StatusView, TodayView } from '../shared/view.ts'

const PANEL = 'garmin-personal'
const PACKAGE_NAME = 'dsh-plugin-garmin-dashboard'
const CHANNEL = '/garmin'

interface RpcFailure {
  ok: false
  error?: { message?: string }
}

interface RpcSuccess {
  ok: true
  value: StatusView | TodayView
}

interface ClientContext {
  connection: {
    rpc: {
      call(channel: string, endpoint: string, payload: unknown): Promise<RpcSuccess | RpcFailure>
    }
  }
  slots: {
    inject(key: string, register: () => void): () => void
    register(options: {
      name: string
      id?: string
      order?: number
      key?: string
      label?: () => string
    }, component: (props: { size?: number }) => unknown): void
  }
}

export const name = 'garmin-personal'
export const inject = ['slots', 'connection']

export function apply(ctx: ClientContext): void {
  ensureGarminStyle()
  const call: Call = (endpoint, payload) => ctx.connection.rpc.call(CHANNEL, endpoint, payload)
  ctx.slots.inject('sidebar.panellist', () => {
    ctx.slots.register({
      name: 'sidebar.panellist',
      id: PANEL,
      order: 50,
      label: () => '佳明仪表盘',
    }, props => <WatchIcon size={props.size} />)
  })
  ctx.slots.inject('main', () => {
    ctx.slots.register({
      name: 'main',
      key: PANEL,
    }, () => <GarminPage call={call} />)
  })
  ctx.slots.inject('settings.plugin.item', () => {
    ctx.slots.register({
      name: 'settings.plugin.item',
      id: PANEL,
      order: 50,
    }, () => <GarminKeyCard call={call} />)
  })
  ctx.slots.inject('plugins.bundle.config', () => {
    ctx.slots.register({
      name: 'plugins.bundle.config',
      key: PACKAGE_NAME,
    }, (props: { view?: string }) => props.view === 'summary' ? null : <GarminKeyCard call={call} defaultOpen />)
  })
}

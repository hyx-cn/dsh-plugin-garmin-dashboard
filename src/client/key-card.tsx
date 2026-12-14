import { useEffect, useState } from 'react'
import type { Call } from './page.tsx'
import type { StatusView, TodayView } from '../shared/view.ts'

const KEY_PAGE = 'https://connect.garmin.cn/app/settings/personalApiToken'

export const GARMIN_KEY_CHANGED = 'dsh-garmin-key-changed'

export function notifyGarminKeyChanged(): void {
  window.dispatchEvent(new Event(GARMIN_KEY_CHANGED))
}

function isStatus(value: StatusView | TodayView): value is StatusView {
  return 'configured' in value
}

export function GarminKeyCard({ call, defaultOpen = false }: { call: Call, defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  const [status, setStatus] = useState<StatusView | undefined>()
  const [key, setKey] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [message, setMessage] = useState<string | undefined>()
  const [pending, setPending] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const refresh = async () => {
    const result = await call('status', {})
    if (!result.ok || !isStatus(result.value)) return
    setStatus(result.value)
  }

  useEffect(() => {
    void refresh()
  }, [])

  const run = async (endpoint: string, payload: unknown) => {
    setPending(true)
    setError(undefined)
    setMessage(undefined)
    try {
      const result = await call(endpoint, payload)
      if (!result.ok) {
        setError(result.error?.message || '请求失败')
        return
      }
      if (!isStatus(result.value)) return
      setStatus(result.value)
      setConfirming(false)
      setMessage(result.value.message)
      if (endpoint === 'save') setKey('')
      notifyGarminKeyChanged()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '请求失败')
    } finally {
      setPending(false)
    }
  }

  const configured = status?.configured === true
  const failed = status?.token === 'failed'
  const badge = !status ? '正在检查' : !configured ? '未配置' : failed ? '连接失败' : status.keySource === 'env' ? '环境变量' : '已配置'

  return (
    <div className={open ? 'garm-key garm-key-open' : 'garm-key'}>
      <button
        type="button"
        className="garm-key-header"
        aria-expanded={open}
        aria-label={`${open ? '收起' : '展开'}：佳明仪表盘`}
        onClick={() => setOpen(value => !value)}
      >
        <span className="garm-key-head">
          <span className="garm-key-name">佳明仪表盘</span>
          <span className="garm-key-desc">中国区 Personal API Key，只保存在本机，不会进对话</span>
        </span>
        <span className={configured && !failed ? 'garm-key-badge' : 'garm-key-badge garm-key-badge-muted'}>{badge}</span>
        <svg className={open ? 'garm-key-chevron garm-key-chevron-open' : 'garm-key-chevron'} width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M3.2 5.2 7 9l3.8-3.8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div className="garm-key-body">
          {status?.note && <p className="garm-key-note">{status.note}</p>}
          {status?.warning && <p className="garm-key-error">{status.warning}</p>}
          {message && <p className={failed ? 'garm-key-error' : 'garm-key-note'}>{message}</p>}
          {error && <p className="garm-key-error">{error}</p>}
          <form onSubmit={event => {
            event.preventDefault()
            void run('save', { key })
          }}>
            <div className="garm-key-field">
              <label htmlFor="garmin-personal-api-key">Personal API Key</label>
              <input
                id="garmin-personal-api-key"
                type="password"
                name="garmin-personal-api-key"
                autoComplete="off"
                spellCheck={false}
                value={key}
                placeholder="粘贴后保存，不再回显"
                onChange={event => setKey(event.target.value)}
              />
            </div>
            <div className="garm-key-footer">
              <a href={KEY_PAGE} target="_blank" rel="noreferrer">申请 Key</a>
              {configured && (
                <button
                  type="button"
                  className="garm-key-quiet"
                  disabled={pending}
                  onClick={() => {
                    if (!confirming) {
                      setConfirming(true)
                      return
                    }
                    void run('clear', {})
                  }}
                >
                  {confirming ? '确认清除' : status?.keySource === 'env' ? '删除本机文件' : '清除 Key'}
                </button>
              )}
              <button type="submit" className="garm-key-save" disabled={pending || key.trim().length === 0}>保存</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

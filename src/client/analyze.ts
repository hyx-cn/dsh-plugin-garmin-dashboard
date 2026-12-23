export const HEALTH_WORKSPACE_TITLE = '健康分析'

export interface WorkspaceRow {
  workspaceId: string
  title: string
}

export interface WorkspaceList {
  items: readonly WorkspaceRow[]
  phase?: string
}

export interface SessionBindingLike {
  session: {
    prompt(content: Array<{ type: 'text', text: string }>, mode: 'queue' | 'steer'): Promise<{ ok: boolean, error?: { message?: string } }>
  }
}

export interface AnalyzeHost {
  workspaces: {
    list: {
      getSnapshot(): WorkspaceList
      subscribe(listener: () => void): () => void
    }
  }
  uiWorkspace: {
    connectWorkspace(workspaceId: string): Promise<string>
    openSession(sessionId: string): void
  }
  sessions: {
    binding(id: string): SessionBindingLike | undefined
  }
}

export function findHealthWorkspace(items: readonly WorkspaceRow[]): WorkspaceRow | undefined {
  return items.find(item => item.title === HEALTH_WORKSPACE_TITLE)
}

export function healthAnalysisPrompt(date?: string): string {
  const day = date ? `${date}（今天）` : '今天'
  return [
    `请根据佳明手表的只读数据，分析我${day}的恢复情况。`,
    '请先调用 garmin_status 确认连接，再读取当天和近 7 天的睡眠、HRV、静息心率、压力、身体电量、血氧、呼吸、步数和活动。',
    '结合这些数据判断今天适合休息、轻松活动还是正常训练，并说明依据。不要输出 Key 或令牌。',
  ].join('')
}

export async function startHealthAnalysis(host: AnalyzeHost, date?: string): Promise<void> {
  const snapshot = await readyWorkspaces(host.workspaces.list)
  const workspace = findHealthWorkspace(snapshot.items)
  if (!workspace) {
    throw new Error(`先建一个名为「${HEALTH_WORKSPACE_TITLE}」的工作区，再点分析今天。`)
  }
  const sessionId = await host.uiWorkspace.connectWorkspace(workspace.workspaceId)
  host.uiWorkspace.openSession(sessionId)
  const binding = await waitBinding(host.sessions, sessionId)
  const result = await binding.session.prompt([{ type: 'text', text: healthAnalysisPrompt(date) }], 'queue')
  if (!result.ok) {
    throw new Error(result.error?.message || '健康分析没有发出去，请在对话里重试。')
  }
}

async function readyWorkspaces(list: AnalyzeHost['workspaces']['list']): Promise<WorkspaceList> {
  const current = list.getSnapshot()
  if (current.phase === undefined || current.phase === 'ready') return current
  return await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      stop()
      reject(new Error('工作区列表还没准备好'))
    }, 5000)
    const stop = list.subscribe(() => {
      const next = list.getSnapshot()
      if (next.phase === undefined || next.phase === 'ready') {
        clearTimeout(timer)
        stop()
        resolve(next)
      }
    })
  })
}

async function waitBinding(sessions: AnalyzeHost['sessions'], sessionId: string): Promise<SessionBindingLike> {
  const started = Date.now()
  while (Date.now() - started < 5000) {
    const binding = sessions.binding(sessionId)
    if (binding) return binding
    await new Promise(resolve => setTimeout(resolve, 40))
  }
  throw new Error('健康分析会话还没准备好')
}

import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { dshHome } from './client.ts'
import { hasDashboardContent, type TodayView } from '../shared/view.ts'

export function dashboardPath(home = dshHome()): string {
  return path.join(home, 'garmin-dashboard.json')
}

export async function readDashboard(home = dshHome()): Promise<{ savedAt: string, view: TodayView } | undefined> {
  try {
    const parsed: unknown = JSON.parse(await readFile(dashboardPath(home), 'utf8'))
    const row = parsed && typeof parsed === 'object' ? parsed as { savedAt?: unknown, view?: unknown } : undefined
    if (!row || typeof row.savedAt !== 'string' || !isTodayView(row.view)) return undefined
    return { savedAt: row.savedAt, view: row.view }
  } catch {
    return undefined
  }
}

export async function writeDashboard(view: TodayView, home = dshHome(), savedAt = new Date().toISOString()): Promise<void> {
  if (!hasDashboardContent(view)) return
  const filePath = dashboardPath(home)
  await mkdir(path.dirname(filePath), { recursive: true })
  await writeFile(filePath, JSON.stringify({ savedAt, view }), { mode: 0o600 })
  await chmod(filePath, 0o600)
}

export async function clearDashboard(home = dshHome()): Promise<void> {
  await rm(dashboardPath(home), { force: true })
}

function isTodayView(value: unknown): value is TodayView {
  if (!value || typeof value !== 'object') return false
  const row = value as { date?: unknown, series?: unknown, activities?: unknown, errors?: unknown }
  return typeof row.date === 'string' && !!row.series && typeof row.series === 'object' && Array.isArray(row.activities) && Array.isArray(row.errors)
}

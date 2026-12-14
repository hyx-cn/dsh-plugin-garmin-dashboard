const MAX_ARRAY = 24
const HEAD = 12
const TAIL = 4
const MAX_STRING = 500
const MAX_JSON_CHARS = 14_000
const PREVIEW_CHARS = 12_000

export function compactForModel(value: unknown): unknown {
  const compacted = compactValue(value)
  const text = JSON.stringify(compacted)
  if (text.length <= MAX_JSON_CHARS) return compacted
  return {
    truncated: true,
    note: '响应太大，只保留了前面一部分。把日期范围缩小后再查。',
    preview: text.slice(0, PREVIEW_CHARS),
  }
}

function compactValue(value: unknown): unknown {
  if (typeof value === 'string') {
    if (value.length <= MAX_STRING) return value
    return `${value.slice(0, MAX_STRING)}…（已截断，原长度 ${value.length}）`
  }
  if (Array.isArray(value)) return compactArray(value)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) out[key] = compactValue(item)
    return out
  }
  return value
}

function compactArray(items: unknown[]): unknown {
  const compacted = items.map(item => compactValue(item))
  if (compacted.length <= MAX_ARRAY) return compacted
  const stats = seriesStats(items)
  return {
    truncated: true,
    total: items.length,
    omitted: items.length - HEAD - TAIL,
    ...(stats ? { stats } : {}),
    head: compacted.slice(0, HEAD),
    tail: compacted.slice(-TAIL),
  }
}

function seriesStats(items: unknown[]): { min: number, max: number } | undefined {
  const numbers: number[] = []
  for (const item of items) {
    if (Array.isArray(item) && typeof item[1] === 'number' && Number.isFinite(item[1])) {
      numbers.push(item[1])
    }
  }
  if (numbers.length === 0) return undefined
  return { min: Math.min(...numbers), max: Math.max(...numbers) }
}

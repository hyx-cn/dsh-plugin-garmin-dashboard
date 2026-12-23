import assert from 'node:assert/strict'
import { chmod, mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  BASE_URL,
  endpointUrl,
  GLOBAL_BASE_URL,
  GarminClient,
  GarminError,
  jwtExpiresAtMs,
  loadKey,
  loadRegion,
  saveKey,
  TOKEN_PATH,
} from './client.ts'

const KEY = 'garmin-personal-api-key-value'

function jwt(expSeconds: number): string {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url')
  const payload = Buffer.from(JSON.stringify({ exp: expSeconds })).toString('base64url')
  return `${header}.${payload}.sig`
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

async function tempDir(): Promise<string> {
  return mkdtemp(path.join(tmpdir(), 'garmin-plugin-'))
}

test('loadKey prefers the environment and otherwise reads a private file', async () => {
  const dir = await tempDir()
  try {
    await assert.rejects(loadKey(dir, {}), /garmin-personal-api-key/)
    const file = path.join(dir, 'garmin-personal-api-key')
    await writeFile(file, `\n${KEY}\n`, { mode: 0o644 })
    await chmod(file, 0o644)
    const loose = await loadKey(dir, {})
    assert.equal(loose.source, 'file')
    assert.equal(loose.key, KEY)
    assert.equal(loose.readableByOthers, true)
    await chmod(file, 0o600)
    const tight = await loadKey(dir, {})
    assert.equal(tight.readableByOthers, false)
    assert.equal(tight.region, 'cn')
    const fromEnv = await loadKey(dir, { GARMIN_PERSONAL_API_KEY: `${KEY}-env` })
    assert.equal(fromEnv.source, 'env')
    assert.equal(fromEnv.key, `${KEY}-env`)
    assert.equal(fromEnv.region, 'cn')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('token exchange is cached until the refresh window', async () => {
  const dir = await tempDir()
  const cachePath = path.join(dir, 'token.json')
  const now = 1_700_000_000_000
  const calls: string[] = []
  const fetchImpl: typeof fetch = async (input, init) => {
    const method = init?.method ?? 'GET'
    calls.push(method)
    const auth = new Headers(init?.headers).get('authorization') ?? ''
    if (method === 'POST') {
      assert.equal(String(input), BASE_URL + TOKEN_PATH)
      assert.equal(auth, `ApiKey ${KEY}`)
      return new Response(jwt(Math.floor(now / 1000) + 86_400), { status: 200 })
    }
    assert.equal(auth.startsWith('Bearer '), true)
    assert.equal(auth.includes(KEY), false)
    return jsonResponse({ steps: 12 })
  }
  try {
    const options = { apiKey: KEY, cachePath, fetch: fetchImpl, now: () => now }
    const first = new GarminClient(options)
    assert.deepEqual(await first.getJson('/usersummary-service/stats/steps/daily/2026-12-07/2026-12-13', undefined), { steps: 12 })
    const info = await stat(cachePath)
    assert.equal(info.mode & 0o077, 0)
    const second = new GarminClient(options)
    await second.getJson('/userprofile-service/userprofile/settings', undefined)
    assert.deepEqual(calls, ['POST', 'GET', 'GET'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a 401 refreshes the bearer token once', async () => {
  const dir = await tempDir()
  const bearers: string[] = []
  let posts = 0
  const fetchImpl: typeof fetch = async (_input, init) => {
    const method = init?.method ?? 'GET'
    const auth = new Headers(init?.headers).get('authorization') ?? ''
    if (method === 'POST') {
      posts += 1
      return new Response(jwt(2_000_000_000 + posts), { status: 200 })
    }
    bearers.push(auth)
    if (bearers.length === 1) return new Response('no', { status: 401 })
    return jsonResponse({ ok: true })
  }
  try {
    const client = new GarminClient({
      apiKey: KEY,
      cachePath: path.join(dir, 'token.json'),
      fetch: fetchImpl,
      now: () => 1_700_000_000_000,
    })
    assert.deepEqual(await client.getJson('/sleep-service/sleep/dailySleep', { date: '2026-12-13' }), { ok: true })
    assert.equal(posts, 2)
    assert.equal(bearers.length, 2)
    assert.notEqual(bearers[0], bearers[1])
    assert.equal(bearers.every(value => value.startsWith('Bearer ') && !value.includes(KEY)), true)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('failures do not echo the key', async () => {
  const dir = await tempDir()
  const fetchImpl: typeof fetch = async () => {
    throw new Error(`socket hang up ${KEY}`)
  }
  try {
    const client = new GarminClient({
      apiKey: KEY,
      cachePath: path.join(dir, 'token.json'),
      fetch: fetchImpl,
    })
    await assert.rejects(
      client.getJson('/userprofile-service/userprofile/settings', undefined),
      (error: unknown) => {
        assert.ok(error instanceof GarminError)
        assert.equal(error.message.includes(KEY), false)
        assert.match(error.message, /\[redacted\]/)
        return true
      },
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('redirects are refused before a token can follow them', async () => {
  const dir = await tempDir()
  const fetchImpl: typeof fetch = async () => {
    throw new Error(`redirect to https://evil.example ${KEY}`)
  }
  try {
    const client = new GarminClient({
      apiKey: KEY,
      cachePath: path.join(dir, 'token.json'),
      fetch: fetchImpl,
    })
    await assert.rejects(client.status(), (error: unknown) => {
      assert.ok(error instanceof GarminError)
      assert.equal(error.code, 'REDIRECT')
      assert.equal(error.message.includes(KEY), false)
      return true
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('activity files stay on disk and must be zip bytes', async () => {
  const dir = await tempDir()
  const saved: string[] = []
  const fetchImpl: typeof fetch = async (input, init) => {
    saved.push(`${init?.method ?? 'GET'} ${String(input)}`)
    if (init?.method === 'POST') return new Response(jwt(2_000_000_000), { status: 200 })
    if (String(input).endsWith('/999')) return jsonResponse({ error: true })
    return new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2]), { status: 200 })
  }
  try {
    const client = new GarminClient({
      apiKey: KEY,
      cachePath: path.join(dir, 'token.json'),
      fetch: fetchImpl,
      now: () => 1_700_000_000_000,
    })
    const file = await client.downloadActivity('42', path.join(dir, 'activities'))
    assert.equal(file.bytes, 6)
    const info = await stat(file.path)
    assert.equal(info.mode & 0o077, 0)
    await assert.rejects(client.downloadActivity('999', path.join(dir, 'activities')), (error: unknown) => {
      assert.ok(error instanceof GarminError)
      assert.equal(error.code, 'BAD_FILE')
      return true
    })
    await assert.rejects(client.downloadActivity('../42', path.join(dir, 'activities')))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('only the official Personal API origins are allowed', () => {
  assert.doesNotThrow(() => new GarminClient({ apiKey: KEY, cachePath: '/tmp/unused', baseUrl: GLOBAL_BASE_URL }))
  assert.throws(
    () => new GarminClient({ apiKey: KEY, cachePath: '/tmp/unused', baseUrl: 'https://evil.example' }),
    (error: unknown) => error instanceof GarminError && error.code === 'BAD_REGION',
  )
  assert.throws(
    () => new GarminClient({ apiKey: KEY, cachePath: '/tmp/unused', baseUrl: GLOBAL_BASE_URL, region: 'cn' }),
    (error: unknown) => error instanceof GarminError && error.code === 'BAD_REGION',
  )
  assert.equal(
    endpointUrl(BASE_URL, '/sleep-service/sleep/dailySleep', { date: '2026-12-13' }),
    `${BASE_URL}/sleep-service/sleep/dailySleep?date=2026-12-13`,
  )
  assert.equal(
    endpointUrl(GLOBAL_BASE_URL, '/sleep-service/sleep/dailySleep', { date: '2026-12-13' }),
    `${GLOBAL_BASE_URL}/sleep-service/sleep/dailySleep?date=2026-12-13`,
  )
  assert.throws(() => endpointUrl(BASE_URL, '/sleep/../../etc/passwd'))
  assert.equal(jwtExpiresAtMs(jwt(1_800_000_000)), 1_800_000_000_000)
  assert.throws(() => jwtExpiresAtMs('not-a-jwt'))
})

test('region is stored beside the key and the environment wins', async () => {
  const dir = await tempDir()
  try {
    assert.deepEqual(await loadRegion(dir, {}), { region: 'cn', source: 'default' })
    await saveKey(KEY, dir, 'global')
    const saved = await loadKey(dir, {})
    assert.equal(saved.region, 'global')
    assert.equal((await loadRegion(dir, {})).source, 'file')
    const fromEnv = await loadRegion(dir, { GARMIN_PERSONAL_API_REGION: 'cn' })
    assert.deepEqual(fromEnv, { region: 'cn', source: 'env' })
    await assert.rejects(loadRegion(dir, { GARMIN_PERSONAL_API_REGION: 'eu' }), /cn 或 global/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a global client exchanges the token on the international host', async () => {
  const dir = await tempDir()
  const calls: string[] = []
  const fetchImpl: typeof fetch = async (input, init) => {
    calls.push(String(input))
    if ((init?.method ?? 'GET') === 'POST') return new Response(jwt(2_000_000_000), { status: 200 })
    return jsonResponse({ ok: true })
  }
  try {
    const client = new GarminClient({
      apiKey: KEY,
      cachePath: path.join(dir, 'token.json'),
      fetch: fetchImpl,
      now: () => 1_700_000_000_000,
      baseUrl: GLOBAL_BASE_URL,
      region: 'global',
    })
    assert.deepEqual(await client.getJson('/userprofile-service/userprofile/settings', undefined), { ok: true })
    assert.equal(calls[0], GLOBAL_BASE_URL + TOKEN_PATH)
    assert.equal(calls[1], `${GLOBAL_BASE_URL}/userprofile-service/userprofile/settings`)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

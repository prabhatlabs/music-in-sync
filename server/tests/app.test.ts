import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { LyricsServiceLike } from '../src/features/lyrics/lyrics.service'
import { createApp } from '../src/app'
import { MemoryRoomStore, RoomManager } from '../src/features/rooms/index'

const lyrics: LyricsServiceLike = {
  lookup: async () => ({ status: 'not-found' }),
}

function makeApp(clientDir: string | null) {
  const rooms = new RoomManager(new MemoryRoomStore())
  return createApp(rooms, 'memory', lyrics, { clientDir })
}

describe('app client static hosting', () => {
  let clientDir: string

  beforeAll(async () => {
    clientDir = await mkdtemp(path.join(tmpdir(), 'music-in-sync-client-'))
    await writeFile(path.join(clientDir, 'index.html'), '<html>app</html>')
    await mkdir(path.join(clientDir, 'assets'))
    await writeFile(path.join(clientDir, 'assets', 'app-abc123.js'), 'console.log(1)')
  })

  afterAll(async () => {
    await rm(clientDir, { recursive: true, force: true })
  })

  test('serves index.html at / with no-cache', async () => {
    const res = await makeApp(clientDir).request('/')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    expect(res.headers.get('cache-control')).toContain('no-cache')
    expect(await res.text()).toContain('<html>app</html>')
  })

  test('serves hashed assets with immutable cache headers', async () => {
    const res = await makeApp(clientDir).request('/assets/app-abc123.js')
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toContain('immutable')
    expect(await res.text()).toContain('console.log(1)')
  })

  test('falls back to index.html for client routes', async () => {
    const res = await makeApp(clientDir).request('/room/ABC123')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/html')
    expect(await res.text()).toContain('<html>app</html>')
  })

  test('unknown API paths still 404 instead of the SPA fallback', async () => {
    const res = await makeApp(clientDir).request('/api/nope')
    expect(res.status).toBe(404)
    expect(res.headers.get('content-type')).not.toContain('text/html')
  })

  test('missing static files still 404', async () => {
    const res = await makeApp(clientDir).request('/assets/missing.js')
    expect(res.status).toBe(404)
  })

  test('API routes still work alongside static hosting', async () => {
    const res = await makeApp(clientDir).request('/api/health')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, store: 'memory' })
  })

  test('no client build means API only', async () => {
    const app = makeApp(path.join(clientDir, 'does-not-exist'))
    expect((await app.request('/api/health')).status).toBe(200)
    expect((await app.request('/')).status).toBe(404)
  })

  test('client hosting can be disabled explicitly', async () => {
    const app = makeApp(null)
    expect((await app.request('/')).status).toBe(404)
  })
})

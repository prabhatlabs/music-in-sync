import { existsSync } from 'node:fs'
import path from 'node:path'
import { serveStatic } from '@hono/bun'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { createLyricsRoutes } from './features/lyrics/lyrics.routes'
import { createLyricsService, type LyricsServiceLike } from './features/lyrics/lyrics.service'
import { createMediaRoutes } from './features/media/media.routes'
import { createRoomRoutes } from './features/rooms/rooms.routes'
import { registerRoomsWebSocket } from './features/rooms/rooms.ws'
import type { RoomManager, StoreKind } from './features/rooms/index'
import { createHealthRoutes } from './health.routes'

export interface CreateAppOptions {
  /**
   * Directory holding the built client (its `index.html`). `undefined`
   * auto-detects the default `server/public`; `null` disables static hosting.
   */
  clientDir?: string | null
}

/**
 * Default location of the built client: `server/public`, next to both
 * `src/` (unbundled) and `dist/` (bundled), so the same relative path
 * resolves correctly however the server is started.
 */
export function getDefaultClientDir(): string {
  return path.resolve(import.meta.dir, '../public')
}

/** Returns the client dir if it holds a built client, otherwise null. */
export function resolveClientDir(clientDir?: string | null): string | null {
  const dir = clientDir === undefined ? getDefaultClientDir() : clientDir
  if (dir === null) return null
  return existsSync(path.join(dir, 'index.html')) ? dir : null
}

function registerClientStatic(app: Hono, clientDir: string): void {
  const indexHtml = path.join(clientDir, 'index.html')
  const assetsDir = `${path.sep}assets${path.sep}`

  app.use(
    serveStatic({
      root: clientDir,
      onFound: (filePath, c) => {
        if (filePath.includes(assetsDir)) {
          // Vite emits content-hashed filenames under /assets.
          c.header('Cache-Control', 'public, max-age=31536000, immutable')
        } else if (path.basename(filePath) === 'index.html') {
          c.header('Cache-Control', 'no-cache')
        }
      },
    }),
  )

  // SPA fallback: extensionless page routes (e.g. /room/ABC123) get index.html
  // so deep links survive a refresh. API/WS misses and missing static files
  // (paths with an extension) stay real 404s.
  app.get('*', (c) => {
    const pathname = c.req.path
    if (pathname === '/api' || pathname.startsWith('/api/') || pathname.startsWith('/ws')) {
      return c.notFound()
    }
    if (path.extname(pathname) !== '') {
      return c.notFound()
    }
    return new Response(Bun.file(indexHtml), {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache',
      },
    })
  })
}

export function createApp(
  rooms: RoomManager,
  store: StoreKind,
  lyrics: LyricsServiceLike = createLyricsService(),
  options: CreateAppOptions = {},
): Hono {
  const app = new Hono()
  app.use('/api/*', cors())
  app.route('/api', createHealthRoutes(store))
  app.route('/api', createRoomRoutes(rooms))
  app.route('/api', createMediaRoutes())
  app.route('/api', createLyricsRoutes(lyrics))
  registerRoomsWebSocket(app, rooms)

  const clientDir = resolveClientDir(options.clientDir)
  if (clientDir !== null) {
    registerClientStatic(app, clientDir)
  }
  return app
}

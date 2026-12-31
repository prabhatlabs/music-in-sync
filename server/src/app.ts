import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { StoreKind } from './data'
import { createLyricsService, type LyricsServiceLike } from './lyrics/service'
import type { RoomManager } from './rooms/RoomManager'
import { createHealthRoutes } from './routes/health'
import { createLyricsRoutes } from './routes/lyrics'
import { createRoomRoutes } from './routes/rooms'
import { createMediaRoutes } from './routes/media'
import { registerWebSocket } from './ws/handler'

export function createApp(
  rooms: RoomManager,
  store: StoreKind,
  lyrics: LyricsServiceLike = createLyricsService(),
): Hono {
  const app = new Hono()
  app.use('/api/*', cors())
  app.route('/api', createHealthRoutes(store))
  app.route('/api', createRoomRoutes(rooms))
  app.route('/api', createMediaRoutes())
  app.route('/api', createLyricsRoutes(lyrics))
  registerWebSocket(app, rooms)
  return app
}

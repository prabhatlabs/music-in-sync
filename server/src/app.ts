import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { createLyricsRoutes } from './features/lyrics/lyrics.routes'
import { createLyricsService, type LyricsServiceLike } from './features/lyrics/lyrics.service'
import { createMediaRoutes } from './features/media/media.routes'
import { createRoomRoutes } from './features/rooms/rooms.routes'
import { registerRoomsWebSocket } from './features/rooms/rooms.ws'
import type { RoomManager, StoreKind } from './features/rooms/index'
import { createHealthRoutes } from './health.routes'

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
  registerRoomsWebSocket(app, rooms)
  return app
}

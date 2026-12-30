import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { StoreKind } from './data'
import type { RoomManager } from './rooms/RoomManager'
import { createHealthRoutes } from './routes/health'
import { createRoomRoutes } from './routes/rooms'
import { createMediaRoutes } from './routes/media'
import { registerWebSocket } from './ws/handler'

export function createApp(rooms: RoomManager, store: StoreKind): Hono {
  const app = new Hono()
  app.use('/api/*', cors())
  app.route('/api', createHealthRoutes(store))
  app.route('/api', createRoomRoutes(rooms))
  app.route('/api', createMediaRoutes())
  registerWebSocket(app, rooms)
  return app
}

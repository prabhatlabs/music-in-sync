import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { RoomManager } from './rooms/RoomManager'
import { healthRoutes } from './routes/health'
import { createRoomRoutes } from './routes/rooms'
import { createMediaRoutes } from './routes/media'
import { registerWebSocket } from './ws/handler'

export function createApp(rooms: RoomManager): Hono {
  const app = new Hono()
  app.use('/api/*', cors())
  app.route('/api', healthRoutes)
  app.route('/api', createRoomRoutes(rooms))
  app.route('/api', createMediaRoutes())
  registerWebSocket(app, rooms)
  return app
}

import { Hono } from 'hono'
import type { RoomManager } from '../rooms/RoomManager'

export function createRoomRoutes(rooms: RoomManager): Hono {
  const app = new Hono()
  app.post('/rooms', async (c) => c.json({ code: await rooms.createCode() }))
  app.get('/rooms/:code', async (c) => {
    const state = await rooms.getState(c.req.param('code'))
    return state ? c.json(state) : c.json({ error: 'Room not found' }, 404)
  })
  return app
}

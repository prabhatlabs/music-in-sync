import { websocket } from '@hono/bun'
import { RoomManager } from './rooms/RoomManager'
import { createApp } from './app'
import { getPort } from './config'

const rooms = new RoomManager()
const app = createApp(rooms)

setInterval(() => rooms.tick(), 1000)

const port = getPort()
const server = Bun.serve({
  port,
  fetch: app.fetch,
  websocket,
})
console.log(`[server] music-in-sync listening on http://localhost:${server.port}`)

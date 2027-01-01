import { websocket } from '@hono/bun'
import { SYNC } from '@music-in-sync/shared'
import { RoomManager } from './rooms/RoomManager'
import { createApp } from './app'
import { getPort } from './config'
import { createRoomStore } from './data'
import { createLyricsService } from './lyrics/service'
import { createLyricsStore } from './lyrics/postgresStore'

const store = await createRoomStore()
const rooms = new RoomManager(store)
const lyrics = createLyricsService({ store: createLyricsStore() })
const app = createApp(rooms, store.kind, lyrics)

setInterval(() => {
  void rooms.tick()
}, SYNC.serverTickMs)

const port = getPort()
const server = Bun.serve({
  port,
  fetch: app.fetch,
  websocket,
})
console.log(
  `[server] music-in-sync listening on http://localhost:${server.port} (store: ${store.kind})`,
)

import { websocket } from '@hono/bun'
import { SYNC } from '@music-in-sync/shared'
import { createApp } from './app'
import { getPort } from './config/env'
import { createServerDeps } from './container'
import { RoomManager } from './features/rooms/index'

const deps = await createServerDeps()
const rooms = new RoomManager(deps.roomStore)
const app = createApp(rooms, deps.roomStore.kind, deps.lyricsService)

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
  `[server] music-in-sync listening on http://localhost:${server.port} (store: ${deps.roomStore.kind})`,
)

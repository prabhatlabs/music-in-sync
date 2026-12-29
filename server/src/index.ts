import { upgradeWebSocket, websocket } from '@hono/bun'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import type { WSContext } from 'hono/ws'
import { RoomManager, type SocketSession } from './rooms'
import { fetchMetadata, parseVideoId, searchYouTube } from './youtube'

const rooms = new RoomManager()
const app = new Hono()
// WSContext is recreated for each event by @hono/bun, so key on the stable raw socket.
const sessions = new WeakMap<object, SocketSession>()

function socketKey(ws: WSContext): object {
  return (ws.raw as object | undefined) ?? ws
}

app.use('/api/*', cors())

app.get('/api/health', (c) => c.json({ ok: true }))

app.post('/api/rooms', (c) => c.json({ code: rooms.createCode() }))

app.get('/api/rooms/:code', (c) => {
  const state = rooms.getState(c.req.param('code'))
  return state ? c.json(state) : c.json({ error: 'Room not found' }, 404)
})

app.get('/api/search', async (c) => {
  const query = c.req.query('q')?.trim() ?? ''
  if (query.length < 2) return c.json({ results: [] })
  try {
    return c.json({ results: await searchYouTube(query) })
  } catch (error) {
    console.error('[search]', error)
    return c.json({ error: 'YouTube search is temporarily unavailable.' }, 502)
  }
})

app.get('/api/metadata', async (c) => {
  const input = c.req.query('url')?.trim() ?? ''
  const videoId = parseVideoId(input)
  if (!videoId) {
    return c.json({ error: 'Enter a valid YouTube or YouTube Music link.' }, 400)
  }
  try {
    return c.json(await fetchMetadata(videoId))
  } catch {
    return c.json({
      videoId,
      title: videoId,
      artist: 'YouTube',
      thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
    })
  }
})

app.get('/api/image', async (c) => {
  const raw = c.req.query('url')?.trim() ?? ''
  let target: URL
  try {
    target = new URL(raw)
  } catch {
    return c.text('Invalid image URL.', 400)
  }
  if (!/^(.*\.)?ytimg\.com$/i.test(target.hostname)) {
    return c.text('Image host is not allowed.', 403)
  }
  if (target.protocol !== 'https:') {
    return c.text('Only HTTPS images are allowed.', 400)
  }
  try {
    const res = await fetch(target.toString(), {
      signal: AbortSignal.timeout(10000),
      headers: { 'User-Agent': 'music-in-sync/1.0' },
    })
    if (!res.ok) return c.text('Image not found.', 502)
    const contentType = res.headers.get('content-type') ?? 'image/jpeg'
    if (!contentType.startsWith('image/')) return c.text('Not an image.', 502)
    const body = await res.arrayBuffer()
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    console.error('[image]', error)
    return c.text('Could not load image.', 502)
  }
})

app.get(
  '/ws',
  upgradeWebSocket(() => ({
    onOpen(_event, ws) {
      const session: SocketSession = {
        roomCode: null,
        clientId: null,
        send: (message) => ws.send(JSON.stringify(message)),
      }
      sessions.set(socketKey(ws), session)
    },
    onMessage(event, ws) {
      const session = sessions.get(socketKey(ws))
      if (!session || typeof event.data !== 'string') return
      void rooms.handleMessage(session, event.data)
    },
    onClose(_event, ws) {
      const key = socketKey(ws)
      const session = sessions.get(key)
      if (session) rooms.leaveSession(session)
      sessions.delete(key)
    },
  })),
)

setInterval(() => rooms.tick(), 1000)

const port = Number(process.env.PORT ?? 3000)
const server = Bun.serve({
  port,
  fetch: app.fetch,
  websocket,
})

console.log(`[server] music-in-sync listening on http://localhost:${server.port}`)

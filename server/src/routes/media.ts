import { Hono } from 'hono'
import { APP, MEDIA, SEARCH } from '@music-in-sync/shared'
import { parseVideoId } from '../youtube/parse'
import { fetchMetadata } from '../youtube/metadata'
import { searchYouTube } from '../youtube/search'
import { defaultThumbnails } from '../youtube/thumbnails'

export function createMediaRoutes(): Hono {
  const app = new Hono()

  app.get('/search', async (c) => {
    const query = c.req.query('q')?.trim() ?? ''
    if (query.length < SEARCH.minQueryLength) return c.json({ results: [] })
    try {
      return c.json({ results: await searchYouTube(query) })
    } catch (error) {
      console.error('[search]', error)
      return c.json({ error: 'YouTube search is temporarily unavailable.' }, 502)
    }
  })

  app.get('/metadata', async (c) => {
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
        thumbnail: defaultThumbnails(videoId),
      })
    }
  })

  app.get('/image', async (c) => {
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
        signal: AbortSignal.timeout(MEDIA.imageTimeoutMs),
        headers: { 'User-Agent': APP.defaultUserAgent },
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

  return app
}

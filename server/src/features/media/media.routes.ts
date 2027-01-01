import { Hono } from 'hono'
import { SEARCH } from '@music-in-sync/shared'
import { proxyYouTubeImage } from './image-proxy'
import { fetchMetadata } from './youtube/metadata'
import { parseVideoId } from './youtube/parse'
import { searchYouTube } from './youtube/search'
import { defaultThumbnails } from './youtube/thumbnails'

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

  app.get('/image', async (c) => proxyYouTubeImage(c.req.query('url') ?? ''))

  return app
}

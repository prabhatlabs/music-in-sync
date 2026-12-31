import { LYRICS_LIMITS, VIDEO_ID_PATTERN } from '@music-in-sync/shared'
import { Hono } from 'hono'
import { LyricsUpstreamError } from '../lyrics/errors'
import type { LyricsServiceLike } from '../lyrics/service'

export function createLyricsRoutes(lyrics: LyricsServiceLike): Hono {
  const app = new Hono()

  app.get('/lyrics', async (c) => {
    const title = c.req.query('title')?.trim() ?? ''
    const artist = c.req.query('artist')?.trim() ?? ''
    const rawDuration = c.req.query('duration')?.trim() ?? ''
    const rawVideoId = c.req.query('videoId')?.trim() ?? ''
    const videoId = rawVideoId || undefined

    if (videoId && !VIDEO_ID_PATTERN.test(videoId)) {
      return c.json({ error: 'A valid video ID is required.' }, 400)
    }
    if (!title || title.length > LYRICS_LIMITS.titleMaxLength) {
      return c.json({ error: 'A valid track title is required.' }, 400)
    }
    if (!artist || artist.length > LYRICS_LIMITS.artistMaxLength) {
      return c.json({ error: 'A valid artist name is required.' }, 400)
    }

    const duration = Number(rawDuration)
    if (
      !rawDuration ||
      !Number.isInteger(duration) ||
      duration < LYRICS_LIMITS.durationMinSeconds ||
      duration > LYRICS_LIMITS.durationMaxSeconds
    ) {
      return c.json({ error: 'A valid track duration in seconds is required.' }, 400)
    }

    try {
      return c.json(
        await lyrics.lookup({
          title,
          artist,
          duration,
          ...(videoId ? { videoId } : {}),
        }),
      )
    } catch (error) {
      if (error instanceof LyricsUpstreamError) {
        if (error.retryAfterSeconds !== undefined) {
          c.header('Retry-After', String(error.retryAfterSeconds))
          return c.json(
            {
              error: 'Lyrics are temporarily unavailable. Please try again shortly.',
              retryAfterSeconds: error.retryAfterSeconds,
            },
            503,
          )
        }
        console.error('[lyrics]', error.message)
        return c.json({ error: 'Lyrics are temporarily unavailable. Please try again.' }, 502)
      }

      console.error('[lyrics]', error)
      return c.json({ error: 'Could not load lyrics right now.' }, 502)
    }
  })

  return app
}

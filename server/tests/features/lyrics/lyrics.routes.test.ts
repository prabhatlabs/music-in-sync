import { describe, expect, test } from 'bun:test'
import type { LyricsResult } from '@music-in-sync/shared'
import { LyricsUpstreamError } from '../../../src/features/lyrics/domain/errors'
import type { LyricsServiceLike } from '../../../src/features/lyrics/lyrics.service'
import type { LyricsLookup } from '../../../src/features/lyrics/domain/types'
import { createLyricsRoutes } from '../../../src/features/lyrics/lyrics.routes'

function makeApp(
  handler: (query: LyricsLookup) => Promise<LyricsResult>,
): { app: ReturnType<typeof createLyricsRoutes>; calls: LyricsLookup[] } {
  const calls: LyricsLookup[] = []
  const service: LyricsServiceLike = {
    lookup: async (query) => {
      calls.push(query)
      return handler(query)
    },
  }
  return { app: createLyricsRoutes(service), calls }
}

describe('lyrics route', () => {
  test('validates and forwards the lookup query', async () => {
    const { app, calls } = makeApp(async () => ({ status: 'not-found' }))
    const res = await app.request(
      '/lyrics?title=Blinding+Lights&artist=The+Weeknd&duration=200',
    )

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ status: 'not-found' })
    expect(calls).toEqual([{ title: 'Blinding Lights', artist: 'The Weeknd', duration: 200 }])
  })

  test('forwards a valid videoId for the YouTube Music fallback', async () => {
    const { app, calls } = makeApp(async () => ({ status: 'not-found' }))
    const res = await app.request(
      '/lyrics?title=Blinding+Lights&artist=The+Weeknd&duration=200&videoId=dQw4w9WgXcQ',
    )

    expect(res.status).toBe(200)
    expect(calls).toEqual([
      {
        title: 'Blinding Lights',
        artist: 'The Weeknd',
        duration: 200,
        videoId: 'dQw4w9WgXcQ',
      },
    ])
  })

  test('rejects missing or invalid parameters', async () => {
    const { app, calls } = makeApp(async () => ({ status: 'not-found' }))

    for (const url of [
      '/lyrics',
      '/lyrics?title=&artist=A&duration=200',
      '/lyrics?title=T&artist=&duration=200',
      `/lyrics?title=${'a'.repeat(201)}&artist=A&duration=200`,
      `/lyrics?title=T&artist=${'a'.repeat(161)}&duration=200`,
      '/lyrics?title=T&artist=A&duration=',
      '/lyrics?title=T&artist=A&duration=0',
      '/lyrics?title=T&artist=A&duration=12.5',
      '/lyrics?title=T&artist=A&duration=3601',
      '/lyrics?title=T&artist=A&duration=200&videoId=short',
      '/lyrics?title=T&artist=A&duration=200&videoId=dQw4w9WgXcQ!',
    ]) {
      const res = await app.request(url)
      expect(res.status).toBe(400)
    }
    expect(calls).toEqual([])
  })

  test('returns 503 and Retry-After for rate limits', async () => {
    const { app } = makeApp(async () => {
      throw new LyricsUpstreamError('rate limited', {
        status: 429,
        retryAfterSeconds: 12,
      })
    })

    const res = await app.request('/lyrics?title=T&artist=A&duration=200')
    expect(res.status).toBe(503)
    expect(res.headers.get('retry-after')).toBe('12')
    expect(await res.json()).toEqual({
      error: 'Lyrics are temporarily unavailable. Please try again shortly.',
      retryAfterSeconds: 12,
    })
  })

  test('returns 502 for other upstream and unexpected errors', async () => {
    const upstream = makeApp(async () => {
      throw new LyricsUpstreamError('down')
    })
    const first = await upstream.app.request('/lyrics?title=T&artist=A&duration=200')
    expect(first.status).toBe(502)
    expect(await first.json()).toEqual({
      error: 'Lyrics are temporarily unavailable. Please try again.',
    })

    const unexpected = makeApp(async () => {
      throw new Error('boom')
    })
    const second = await unexpected.app.request('/lyrics?title=T&artist=A&duration=200')
    expect(second.status).toBe(502)
    expect(await second.json()).toEqual({ error: 'Could not load lyrics right now.' })
  })
})

import { describe, expect, spyOn, test } from 'bun:test'
import type { LyricsResult } from '@music-in-sync/shared'
import { LyricsUpstreamError } from './errors'
import {
  LyricsService,
  type LrclibClientLike,
  type PlainLyricsClientLike,
  type YouTubeLyricsClientLike,
} from './service'
import type { LrclibRecord, LyricsLookup, TrackCandidate } from './types'
import type { YouTubeLyricsResult } from './youtube'

function record(overrides: Partial<LrclibRecord> = {}): LrclibRecord {
  return {
    id: 1,
    trackName: 'Blinding Lights',
    artistName: 'The Weeknd',
    albumName: 'After Hours',
    duration: 200,
    instrumental: false,
    plainLyrics: 'Plain lyrics',
    syncedLyrics: '[00:01.00]Synced lyrics',
    ...overrides,
  }
}

const query: LyricsLookup = {
  title: 'Blinding Lights',
  artist: 'The Weeknd',
  duration: 200,
}

function fakeLrclib(options: {
  get?: (params: TrackCandidate & { duration: number }) => Promise<LrclibRecord | null>
  search?: (params: TrackCandidate) => Promise<LrclibRecord[]>
} = {}): LrclibClientLike & {
  getCalls: Array<TrackCandidate & { duration: number }>
  searchCalls: TrackCandidate[]
} {
  const getCalls: Array<TrackCandidate & { duration: number }> = []
  const searchCalls: TrackCandidate[] = []
  return {
    getCalls,
    searchCalls,
    async get(params) {
      getCalls.push(params)
      return options.get ? options.get(params) : null
    },
    async search(params) {
      searchCalls.push(params)
      return options.search ? options.search(params) : []
    },
  }
}

function fakeOvh(
  result: string | null = null,
): PlainLyricsClientLike & { calls: Array<[string, string]> } {
  const calls: Array<[string, string]> = []
  return {
    calls,
    async getPlain(artist, title) {
      calls.push([artist, title])
      return result
    },
  }
}

function fakeYouTube(
  handler: (videoId: string) => Promise<YouTubeLyricsResult | null>,
): YouTubeLyricsClientLike & { calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    async getLyrics(videoId) {
      calls.push(videoId)
      return handler(videoId)
    },
  }
}

const videoQuery: LyricsLookup = {
  ...query,
  videoId: 'dQw4w9WgXcQ',
}

describe('LyricsService', () => {
  test('returns a synced /api/get hit without searching or calling fallback', async () => {
    const lrclib = fakeLrclib({ get: async () => record() })
    const ovh = fakeOvh('Ovh lyrics')
    const service = new LyricsService({ youtube: null, lrclib, ovh, requestGapMs: 0 })

    const result = await service.lookup(query)

    expect(result).toEqual({
      status: 'found',
      kind: 'synced',
      source: 'lrclib',
      trackName: 'Blinding Lights',
      artistName: 'The Weeknd',
      syncedLines: [{ timeMs: 1000, text: 'Synced lyrics' }],
      plainLyrics: 'Plain lyrics',
    })
    expect(lrclib.getCalls).toEqual([
      { title: 'Blinding Lights', artist: 'The Weeknd', duration: 200 },
    ])
    expect(lrclib.searchCalls).toEqual([])
    expect(ovh.calls).toEqual([])
  })

  test('falls back to search when /api/get misses and filters by duration', async () => {
    const lrclib = fakeLrclib({
      search: async () => [
        record({ id: 1, duration: 263, syncedLyrics: '[00:01.00]Wrong version' }),
        record({ id: 2, duration: 200, syncedLyrics: '[00:01.00]Right version' }),
      ],
    })
    const ovh = fakeOvh()
    const service = new LyricsService({ youtube: null, lrclib, ovh, requestGapMs: 0 })

    const result = await service.lookup(query)

    expect(result.status).toBe('found')
    if (result.status === 'found' && result.kind === 'synced') {
      expect(result.syncedLines).toEqual([{ timeMs: 1000, text: 'Right version' }])
    } else {
      throw new Error('expected synced lyrics')
    }
    expect(lrclib.getCalls).toHaveLength(1)
    expect(lrclib.searchCalls).toEqual([{ title: 'Blinding Lights', artist: 'The Weeknd' }])
    expect(ovh.calls).toEqual([])
  })

  test('tries search for synced lyrics when /api/get only has plain lyrics', async () => {
    const lrclib = fakeLrclib({
      get: async () => record({ plainLyrics: 'Get plain', syncedLyrics: null }),
      search: async () => [record({ id: 2, syncedLyrics: '[00:01.00]Search synced' })],
    })
    const service = new LyricsService({ youtube: null, lrclib, ovh: null, requestGapMs: 0 })

    const result = await service.lookup(query)

    expect(result.status).toBe('found')
    if (result.status === 'found' && result.kind === 'synced') {
      expect(result.syncedLines[0]?.text).toBe('Search synced')
    } else {
      throw new Error('expected synced lyrics')
    }
    expect(lrclib.searchCalls).toHaveLength(1)
  })

  test('returns plain LRCLIB lyrics when no synced version is available', async () => {
    const lrclib = fakeLrclib({
      get: async () => record({ syncedLyrics: null }),
      search: async () => [record({ id: 2, syncedLyrics: null, plainLyrics: 'Other plain' })],
    })
    const service = new LyricsService({ youtube: null, lrclib, ovh: null, requestGapMs: 0 })

    const result = await service.lookup(query)

    expect(result).toEqual({
      status: 'found',
      kind: 'plain',
      source: 'lrclib',
      trackName: 'Blinding Lights',
      artistName: 'The Weeknd',
      plainLyrics: 'Plain lyrics',
    })
  })

  test('uses Lyrics.ovh only when LRCLIB finds no lyrics', async () => {
    const lrclib = fakeLrclib()
    const ovh = fakeOvh('Ovh plain lyrics')
    const service = new LyricsService({ youtube: null, lrclib, ovh, requestGapMs: 0 })

    const result = await service.lookup(query)

    expect(result).toEqual({
      status: 'found',
      kind: 'plain',
      source: 'lyrics.ovh',
      trackName: 'Blinding Lights',
      artistName: 'The Weeknd',
      plainLyrics: 'Ovh plain lyrics',
    })
    expect(lrclib.getCalls).toHaveLength(1)
    expect(lrclib.searchCalls).toHaveLength(1)
    expect(ovh.calls).toEqual([['The Weeknd', 'Blinding Lights']])
  })

  test('returns not-found when both providers miss', async () => {
    const lrclib = fakeLrclib()
    const ovh = fakeOvh(null)
    const service = new LyricsService({ youtube: null, lrclib, ovh, requestGapMs: 0 })

    expect(await service.lookup(query)).toEqual({ status: 'not-found' })
  })

  test('returns instrumental records', async () => {
    const lrclib = fakeLrclib({
      get: async () =>
        record({ instrumental: true, plainLyrics: null, syncedLyrics: null }),
    })
    const service = new LyricsService({ youtube: null, lrclib, ovh: null, requestGapMs: 0 })

    expect(await service.lookup(query)).toEqual({
      status: 'instrumental',
      source: 'lrclib',
      trackName: 'Blinding Lights',
      artistName: 'The Weeknd',
    })
  })

  test('caches results and dedupes concurrent identical lookups', async () => {
    let resolveGet: ((value: LrclibRecord | null) => void) | null = null
    const lrclib = fakeLrclib({
      get: () =>
        new Promise((resolve) => {
          resolveGet = resolve
        }),
    })
    const service = new LyricsService({ youtube: null, lrclib, ovh: null, requestGapMs: 0 })

    const first = service.lookup(query)
    const second = service.lookup({ ...query, title: '  Blinding   Lights ' })
    for (let i = 0; i < 10 && lrclib.getCalls.length === 0; i++) await Promise.resolve()
    expect(lrclib.getCalls).toHaveLength(1)

    resolveGet!(record())
    const [a, b] = await Promise.all([first, second])
    expect(a).toEqual(b)

    const third = await service.lookup(query)
    expect(third).toEqual(a)
    expect(lrclib.getCalls).toHaveLength(1)
  })

  test('expires cached results using the configured TTLs', async () => {
    let now = 1000
    const lrclib = fakeLrclib({ get: async () => null })
    const service = new LyricsService({ youtube: null,
      lrclib,
      ovh: null,
      now: () => now,
      notFoundTtlMs: 500,
      requestGapMs: 0,
    })

    await service.lookup(query)
    expect(lrclib.getCalls).toHaveLength(1)

    now += 499
    await service.lookup(query)
    expect(lrclib.getCalls).toHaveLength(1)

    now += 2
    await service.lookup(query)
    expect(lrclib.getCalls).toHaveLength(2)
  })

  test('serializes outbound LRCLIB requests with the configured gap', async () => {
    let now = 0
    const sleeps: number[] = []
    const lrclib = fakeLrclib()
    const service = new LyricsService({ youtube: null,
      lrclib,
      ovh: null,
      now: () => now,
      sleep: async (ms) => {
        sleeps.push(ms)
        now += ms
      },
      requestGapMs: 250,
    })

    await service.lookup(query)
    await service.lookup({ ...query, title: 'Another Song' })

    // First lookup: /api/get then /api/search; second lookup: /api/get then
    // /api/search. Each request after the first waits 250ms.
    expect(lrclib.getCalls).toHaveLength(2)
    expect(lrclib.searchCalls).toHaveLength(2)
    expect(sleeps).toEqual([250, 250, 250])
  })

  test('honors Retry-After with a shared cooldown and rejects while cooling down', async () => {
    let now = 0
    const sleeps: number[] = []
    let attempts = 0
    const lrclib = fakeLrclib({
      get: async () => {
        attempts++
        throw new LyricsUpstreamError('LRCLIB rate limited', {
          status: 429,
          retryAfterSeconds: 3,
        })
      },
    })
    const service = new LyricsService({ youtube: null,
      lrclib,
      ovh: null,
      now: () => now,
      sleep: async (ms) => {
        sleeps.push(ms)
        now += ms
      },
      random: () => 0,
      requestGapMs: 250,
    })

    let firstError: unknown
    try {
      await service.lookup(query)
    } catch (error) {
      firstError = error
    }
    expect(firstError).toBeInstanceOf(LyricsUpstreamError)
    expect((firstError as LyricsUpstreamError).retryAfterSeconds).toBe(3)
    expect(attempts).toBe(1)

    let cooldownError: unknown
    try {
      await service.lookup({ ...query, title: 'Different Song' })
    } catch (error) {
      cooldownError = error
    }
    expect(cooldownError).toBeInstanceOf(LyricsUpstreamError)
    expect((cooldownError as LyricsUpstreamError).retryAfterSeconds).toBe(3)
    expect((cooldownError as LyricsUpstreamError).status).toBe(429)
    expect(attempts).toBe(1)
    expect(sleeps).toEqual([])
  })

  test('keeps a usable first candidate result when a second candidate fails', async () => {
    const lrclib = fakeLrclib({
      get: async (params) => {
        if (params.title === 'Blinding Lights') {
          return record({ syncedLyrics: null, plainLyrics: 'Plain only' })
        }
        throw new LyricsUpstreamError('boom')
      },
      search: async (params) => {
        if (params.title === 'Blinding Lights') return []
        throw new LyricsUpstreamError('boom')
      },
    })
    const service = new LyricsService({ youtube: null, lrclib, ovh: null, requestGapMs: 0 })

    const result = await service.lookup({
      title: 'The Weeknd - Blinding Lights',
      artist: 'The Weeknd',
      duration: 200,
    })

    expect(result).toMatchObject({
      status: 'found',
      kind: 'plain',
      source: 'lrclib',
      plainLyrics: 'Plain only',
    })
  })

  test('propagates first-candidate upstream failures', async () => {
    const lrclib = fakeLrclib({
      get: async () => {
        throw new LyricsUpstreamError('LRCLIB down', { status: 500 })
      },
    })
    const service = new LyricsService({ youtube: null, lrclib, ovh: null, requestGapMs: 0 })

    await expect(service.lookup(query)).rejects.toBeInstanceOf(LyricsUpstreamError)
  })

  test('falls back when the first provider result is not a matching record', async () => {
    const lrclib = fakeLrclib({
      get: async () => record({ trackName: 'Something Else', artistName: 'Someone Else' }),
      search: async () => [],
    })
    const ovh = fakeOvh('Fallback')
    const service = new LyricsService({ youtube: null, lrclib, ovh, requestGapMs: 0 })

    const result: LyricsResult = await service.lookup(query)
    expect(result).toMatchObject({ source: 'lyrics.ovh', kind: 'plain' })
    expect(lrclib.searchCalls).toHaveLength(1)
  })

  test('skips YouTube Music when LRCLIB already returned synced lyrics', async () => {
    const lrclib = fakeLrclib({ get: async () => record() })
    const youtube = fakeYouTube(async () => ({
      syncedLines: [{ timeMs: 1000, text: 'YouTube synced' }],
      plainLyrics: 'YouTube synced',
    }))
    const service = new LyricsService({
      lrclib,
      youtube,
      ovh: null,
      requestGapMs: 0,
    })

    const result = await service.lookup(videoQuery)

    expect(result).toMatchObject({ source: 'lrclib', kind: 'synced' })
    expect(youtube.calls).toEqual([])
  })

  test('prefers YouTube synced lyrics over LRCLIB plain lyrics', async () => {
    const lrclib = fakeLrclib({
      get: async () => record({ syncedLyrics: null, plainLyrics: 'LRCLIB plain' }),
      search: async () => [],
    })
    const youtube = fakeYouTube(async () => ({
      syncedLines: [
        { timeMs: 500, text: 'YouTube first' },
        { timeMs: 1500, text: 'YouTube second' },
      ],
      plainLyrics: 'YouTube first\nYouTube second',
    }))
    const service = new LyricsService({
      lrclib,
      youtube,
      ovh: null,
      requestGapMs: 0,
    })

    const result = await service.lookup(videoQuery)

    expect(result).toEqual({
      status: 'found',
      kind: 'synced',
      source: 'youtube',
      trackName: 'Blinding Lights',
      artistName: 'The Weeknd',
      syncedLines: [
        { timeMs: 500, text: 'YouTube first' },
        { timeMs: 1500, text: 'YouTube second' },
      ],
      plainLyrics: 'YouTube first\nYouTube second',
    })
    expect(youtube.calls).toEqual(['dQw4w9WgXcQ'])
  })

  test('keeps LRCLIB plain lyrics when YouTube only has plain lyrics', async () => {
    const lrclib = fakeLrclib({
      get: async () => record({ syncedLyrics: null, plainLyrics: 'LRCLIB plain' }),
      search: async () => [],
    })
    const youtube = fakeYouTube(async () => ({
      syncedLines: null,
      plainLyrics: 'YouTube plain',
    }))
    const service = new LyricsService({
      lrclib,
      youtube,
      ovh: null,
      requestGapMs: 0,
    })

    const result = await service.lookup(videoQuery)

    expect(result).toMatchObject({
      source: 'lrclib',
      kind: 'plain',
      plainLyrics: 'LRCLIB plain',
    })
    expect(youtube.calls).toEqual(['dQw4w9WgXcQ'])
  })

  test('uses YouTube synced lyrics before Lyrics.ovh when LRCLIB misses', async () => {
    const lrclib = fakeLrclib()
    const youtube = fakeYouTube(async () => ({
      syncedLines: [{ timeMs: 1000, text: 'YouTube synced' }],
      plainLyrics: 'YouTube synced',
    }))
    const ovh = fakeOvh('Ovh plain')
    const service = new LyricsService({
      lrclib,
      youtube,
      ovh,
      requestGapMs: 0,
    })

    const result = await service.lookup(videoQuery)

    expect(result).toMatchObject({
      status: 'found',
      kind: 'synced',
      source: 'youtube',
      syncedLines: [{ timeMs: 1000, text: 'YouTube synced' }],
    })
    expect(ovh.calls).toEqual([])
  })

  test('uses YouTube plain lyrics before Lyrics.ovh when LRCLIB misses', async () => {
    const lrclib = fakeLrclib()
    const youtube = fakeYouTube(async () => ({
      syncedLines: null,
      plainLyrics: 'YouTube plain',
    }))
    const ovh = fakeOvh('Ovh plain')
    const service = new LyricsService({
      lrclib,
      youtube,
      ovh,
      requestGapMs: 0,
    })

    const result = await service.lookup(videoQuery)

    expect(result).toEqual({
      status: 'found',
      kind: 'plain',
      source: 'youtube',
      trackName: 'Blinding Lights',
      artistName: 'The Weeknd',
      plainLyrics: 'YouTube plain',
    })
    expect(ovh.calls).toEqual([])
  })

  test('falls through to Lyrics.ovh when YouTube returns no lyrics', async () => {
    const lrclib = fakeLrclib()
    const youtube = fakeYouTube(async () => null)
    const ovh = fakeOvh('Ovh plain')
    const service = new LyricsService({
      lrclib,
      youtube,
      ovh,
      requestGapMs: 0,
    })

    expect(await service.lookup(videoQuery)).toMatchObject({
      source: 'lyrics.ovh',
      kind: 'plain',
      plainLyrics: 'Ovh plain',
    })
    expect(youtube.calls).toEqual(['dQw4w9WgXcQ'])
    expect(ovh.calls).toEqual([['The Weeknd', 'Blinding Lights']])
  })

  test('ignores YouTube failures while keeping LRCLIB and Lyrics.ovh fallbacks', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const youtube = fakeYouTube(async () => {
        throw new Error('YouTube down')
      })
      const lrclib = fakeLrclib({
        get: async () => record({ syncedLyrics: null, plainLyrics: 'LRCLIB plain' }),
        search: async () => [],
      })
      const withPlain = new LyricsService({
        lrclib,
        youtube,
        ovh: null,
        requestGapMs: 0,
      })
      expect(await withPlain.lookup(videoQuery)).toMatchObject({
        source: 'lrclib',
        kind: 'plain',
        plainLyrics: 'LRCLIB plain',
      })

      const noMatch = new LyricsService({
        lrclib: fakeLrclib(),
        youtube,
        ovh: fakeOvh('Ovh fallback'),
        requestGapMs: 0,
      })
      expect(await noMatch.lookup(videoQuery)).toMatchObject({
        source: 'lyrics.ovh',
        kind: 'plain',
        plainLyrics: 'Ovh fallback',
      })
    } finally {
      warn.mockRestore()
    }
  })

  test('skips YouTube Music when no videoId was provided', async () => {
    const youtube = fakeYouTube(async () => ({
      syncedLines: [{ timeMs: 1000, text: 'YouTube synced' }],
      plainLyrics: 'YouTube synced',
    }))
    const service = new LyricsService({
      lrclib: fakeLrclib(),
      youtube,
      ovh: fakeOvh('Ovh plain'),
      requestGapMs: 0,
    })

    expect(await service.lookup(query)).toMatchObject({
      source: 'lyrics.ovh',
      kind: 'plain',
    })
    expect(youtube.calls).toEqual([])
  })

  test('does not check YouTube Music for LRCLIB instrumental tracks', async () => {
    const lrclib = fakeLrclib({
      get: async () =>
        record({ instrumental: true, plainLyrics: null, syncedLyrics: null }),
    })
    const youtube = fakeYouTube(async () => ({
      syncedLines: [{ timeMs: 1000, text: 'Should not be used' }],
      plainLyrics: 'Should not be used',
    }))
    const service = new LyricsService({
      lrclib,
      youtube,
      ovh: null,
      requestGapMs: 0,
    })

    expect(await service.lookup(videoQuery)).toMatchObject({
      status: 'instrumental',
      source: 'lrclib',
    })
    expect(youtube.calls).toEqual([])
  })

  test('includes videoId in the cache key', async () => {
    const youtube = fakeYouTube(async (videoId) =>
      videoId === 'dQw4w9WgXcQ'
        ? {
            syncedLines: [{ timeMs: 1000, text: 'First video synced' }],
            plainLyrics: 'First video synced',
          }
        : { syncedLines: null, plainLyrics: 'Second video plain' },
    )
    const service = new LyricsService({
      lrclib: fakeLrclib(),
      youtube,
      ovh: null,
      requestGapMs: 0,
    })

    const first = await service.lookup(videoQuery)
    const cached = await service.lookup(videoQuery)
    const second = await service.lookup({
      ...videoQuery,
      videoId: '9bZkp7q19f0',
    })

    expect(first).toMatchObject({ kind: 'synced', source: 'youtube' })
    expect(cached).toEqual(first)
    expect(second).toMatchObject({
      kind: 'plain',
      source: 'youtube',
      plainLyrics: 'Second video plain',
    })
    expect(youtube.calls).toEqual(['dQw4w9WgXcQ', '9bZkp7q19f0'])
  })
})

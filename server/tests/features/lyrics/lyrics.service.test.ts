import { describe, expect, test } from 'bun:test'
import type { LyricsResult } from '@music-in-sync/shared'
import { LyricsUpstreamError } from '../../../src/features/lyrics/domain/errors'
import { LyricsService } from '../../../src/features/lyrics/lyrics.service'
import type { LrclibRecord } from '../../../src/features/lyrics/domain/types'
import {
  fakeLrclib,
  fakeOvh,
  lrclibRecord as record,
  songQuery as query,
} from '../../support/lyrics-fakes'


describe('LyricsService', () => {
  test('returns a synced /api/get hit without searching or calling fallback', async () => {
    const lrclib = fakeLrclib({ get: async () => record() })
    const ovh = fakeOvh('Ovh lyrics')
    const service = new LyricsService({ youtube: null, jiosaavn: null, lrclib, ovh, requestGapMs: 0 })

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
    const service = new LyricsService({ youtube: null, jiosaavn: null, lrclib, ovh, requestGapMs: 0 })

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
    const service = new LyricsService({ youtube: null, jiosaavn: null, lrclib, ovh: null, requestGapMs: 0 })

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
    const service = new LyricsService({ youtube: null, jiosaavn: null, lrclib, ovh: null, requestGapMs: 0 })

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
    const service = new LyricsService({ youtube: null, jiosaavn: null, lrclib, ovh, requestGapMs: 0 })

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
    const service = new LyricsService({ youtube: null, jiosaavn: null, lrclib, ovh, requestGapMs: 0 })

    expect(await service.lookup(query)).toEqual({ status: 'not-found' })
  })

  test('returns instrumental records', async () => {
    const lrclib = fakeLrclib({
      get: async () =>
        record({ instrumental: true, plainLyrics: null, syncedLyrics: null }),
    })
    const service = new LyricsService({ youtube: null, jiosaavn: null, lrclib, ovh: null, requestGapMs: 0 })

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
    const service = new LyricsService({ youtube: null, jiosaavn: null, lrclib, ovh: null, requestGapMs: 0 })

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
      jiosaavn: null,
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
      jiosaavn: null,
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
      jiosaavn: null,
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
    const service = new LyricsService({ youtube: null, jiosaavn: null, lrclib, ovh: null, requestGapMs: 0 })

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
    const service = new LyricsService({ youtube: null, jiosaavn: null, lrclib, ovh: null, requestGapMs: 0 })

    await expect(service.lookup(query)).rejects.toBeInstanceOf(LyricsUpstreamError)
  })

  test('falls back when the first provider result is not a matching record', async () => {
    const lrclib = fakeLrclib({
      get: async () => record({ trackName: 'Something Else', artistName: 'Someone Else' }),
      search: async () => [],
    })
    const ovh = fakeOvh('Fallback')
    const service = new LyricsService({ youtube: null, jiosaavn: null, lrclib, ovh, requestGapMs: 0 })

    const result: LyricsResult = await service.lookup(query)
    expect(result).toMatchObject({ source: 'lyrics.ovh', kind: 'plain' })
    expect(lrclib.searchCalls).toHaveLength(1)
  })
})

import { describe, expect, spyOn, test } from 'bun:test'
import { LyricsService } from '../../../src/features/lyrics/lyrics.service'
import {
  fakeJioSaavn,
  fakeLrclib,
  fakeOvh,
  fakeYouTube,
  lrclibRecord as record,
  songQuery as query,
  songVideoQuery as videoQuery,
} from '../../support/lyrics-fakes'

describe('LyricsService provider fallbacks', () => {
  test('skips YouTube Music when LRCLIB already returned synced lyrics', async () => {
    const lrclib = fakeLrclib({ get: async () => record() })
    const youtube = fakeYouTube(async () => ({
      syncedLines: [{ timeMs: 1000, text: 'YouTube synced' }],
      plainLyrics: 'YouTube synced',
    }))
    const service = new LyricsService({
      lrclib,
      youtube,
      jiosaavn: null,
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
      jiosaavn: null,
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
      jiosaavn: null,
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
      jiosaavn: null,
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
      jiosaavn: null,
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
      jiosaavn: null,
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
        jiosaavn: null,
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
        jiosaavn: null,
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
      jiosaavn: null,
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
      jiosaavn: null,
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
      jiosaavn: null,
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

  test('does not call JioSaavn when LRCLIB returns synced or plain lyrics', async () => {
    const jiosaavn = fakeJioSaavn(async () => ({
      trackName: 'Blinding Lights',
      artistName: 'The Weeknd',
      plainLyrics: 'JioSaavn plain',
    }))

    const syncedService = new LyricsService({
      lrclib: fakeLrclib({ get: async () => record() }),
      youtube: null,
      jiosaavn,
      ovh: null,
      requestGapMs: 0,
    })
    expect(await syncedService.lookup(query)).toMatchObject({
      source: 'lrclib',
      kind: 'synced',
    })

    const plainService = new LyricsService({
      lrclib: fakeLrclib({
        get: async () => record({ syncedLyrics: null, plainLyrics: 'LRCLIB plain' }),
        search: async () => [],
      }),
      youtube: null,
      jiosaavn,
      ovh: null,
      requestGapMs: 0,
    })
    expect(await plainService.lookup(query)).toMatchObject({
      source: 'lrclib',
      kind: 'plain',
      plainLyrics: 'LRCLIB plain',
    })
    expect(jiosaavn.calls).toEqual([])
  })

  test('prefers YouTube synced lyrics over JioSaavn plain lyrics', async () => {
    const jiosaavn = fakeJioSaavn(async () => ({
      trackName: 'Blinding Lights',
      artistName: 'The Weeknd',
      plainLyrics: 'JioSaavn plain',
    }))
    const service = new LyricsService({
      lrclib: fakeLrclib(),
      youtube: fakeYouTube(async () => ({
        syncedLines: [{ timeMs: 1000, text: 'YouTube synced' }],
        plainLyrics: 'YouTube synced',
      })),
      jiosaavn,
      ovh: null,
      requestGapMs: 0,
    })

    expect(await service.lookup(videoQuery)).toMatchObject({
      source: 'youtube',
      kind: 'synced',
    })
    expect(jiosaavn.calls).toEqual([])
  })

  test('uses JioSaavn plain lyrics when LRCLIB misses, before YouTube plain and Lyrics.ovh', async () => {
    const jiosaavn = fakeJioSaavn(async () => ({
      trackName: 'Blinding Lights',
      artistName: 'The Weeknd',
      plainLyrics: 'JioSaavn plain',
    }))
    const ovh = fakeOvh('Ovh plain')
    const service = new LyricsService({
      lrclib: fakeLrclib(),
      youtube: fakeYouTube(async () => ({
        syncedLines: null,
        plainLyrics: 'YouTube plain',
      })),
      jiosaavn,
      ovh,
      requestGapMs: 0,
    })

    expect(await service.lookup(videoQuery)).toEqual({
      status: 'found',
      kind: 'plain',
      source: 'jiosaavn',
      trackName: 'Blinding Lights',
      artistName: 'The Weeknd',
      plainLyrics: 'JioSaavn plain',
    })
    expect(jiosaavn.calls).toEqual([{ title: 'Blinding Lights', artist: 'The Weeknd' }])
    expect(ovh.calls).toEqual([])
  })

  test('tries JioSaavn with each track candidate until one matches', async () => {
    const jiosaavn = fakeJioSaavn(async (candidate) =>
      candidate.title === 'Blinding Lights'
        ? null
        : {
            trackName: candidate.title,
            artistName: candidate.artist,
            plainLyrics: 'Second candidate plain',
          },
    )
    const service = new LyricsService({
      lrclib: fakeLrclib(),
      youtube: null,
      jiosaavn,
      ovh: null,
      requestGapMs: 0,
    })

    const result = await service.lookup({
      title: 'The Weeknd - Blinding Lights',
      artist: 'The Weeknd',
      duration: 200,
    })

    expect(result).toMatchObject({
      source: 'jiosaavn',
      kind: 'plain',
      plainLyrics: 'Second candidate plain',
    })
    expect(jiosaavn.calls).toEqual([
      { title: 'Blinding Lights', artist: 'The Weeknd' },
      { title: 'The Weeknd - Blinding Lights', artist: 'The Weeknd' },
    ])
  })

  test('falls through to YouTube plain when JioSaavn misses or fails', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const missing = new LyricsService({
        lrclib: fakeLrclib(),
        youtube: fakeYouTube(async () => ({
          syncedLines: null,
          plainLyrics: 'YouTube plain',
        })),
        jiosaavn: fakeJioSaavn(async () => null),
        ovh: fakeOvh('Ovh plain'),
        requestGapMs: 0,
      })
      expect(await missing.lookup(videoQuery)).toMatchObject({
        source: 'youtube',
        kind: 'plain',
        plainLyrics: 'YouTube plain',
      })

      const failing = new LyricsService({
        lrclib: fakeLrclib(),
        youtube: fakeYouTube(async () => ({
          syncedLines: null,
          plainLyrics: 'YouTube plain',
        })),
        jiosaavn: fakeJioSaavn(async () => {
          throw new Error('JioSaavn down')
        }),
        ovh: fakeOvh('Ovh plain'),
        requestGapMs: 0,
      })
      expect(await failing.lookup(videoQuery)).toMatchObject({
        source: 'youtube',
        kind: 'plain',
        plainLyrics: 'YouTube plain',
      })
    } finally {
      warn.mockRestore()
    }
  })

  test('does not call JioSaavn for LRCLIB instrumental tracks', async () => {
    const jiosaavn = fakeJioSaavn(async () => ({
      trackName: 'Blinding Lights',
      artistName: 'The Weeknd',
      plainLyrics: 'Should not be used',
    }))
    const service = new LyricsService({
      lrclib: fakeLrclib({
        get: async () =>
          record({ instrumental: true, plainLyrics: null, syncedLyrics: null }),
      }),
      youtube: null,
      jiosaavn,
      ovh: null,
      requestGapMs: 0,
    })

    expect(await service.lookup(videoQuery)).toMatchObject({
      status: 'instrumental',
      source: 'lrclib',
    })
    expect(jiosaavn.calls).toEqual([])
  })

  const devanagariPlain = 'प्यार मोहब्बत ज़िंदगी'
  const latinPlain = 'Roman plain lyrics with several words'
  const devanagariLrclib = () =>
    fakeLrclib({
      get: async () => record({ syncedLyrics: null, plainLyrics: devanagariPlain }),
      search: async () => [],
    })

  test('prefers Latin JioSaavn plain lyrics over non-Latin LRCLIB plain lyrics', async () => {
    const jiosaavn = fakeJioSaavn(async () => ({
      trackName: 'Blinding Lights',
      artistName: 'The Weeknd',
      plainLyrics: latinPlain,
    }))
    const service = new LyricsService({
      lrclib: devanagariLrclib(),
      youtube: null,
      jiosaavn,
      ovh: null,
      requestGapMs: 0,
    })

    expect(await service.lookup(query)).toMatchObject({
      source: 'jiosaavn',
      kind: 'plain',
      plainLyrics: latinPlain,
    })
    expect(jiosaavn.calls).toHaveLength(1)
  })

  test('prefers Latin YouTube plain lyrics over non-Latin LRCLIB plain lyrics', async () => {
    const ovh = fakeOvh('Ovh plain')
    const service = new LyricsService({
      lrclib: devanagariLrclib(),
      youtube: fakeYouTube(async () => ({ syncedLines: null, plainLyrics: latinPlain })),
      jiosaavn: fakeJioSaavn(async () => null),
      ovh,
      requestGapMs: 0,
    })

    expect(await service.lookup(videoQuery)).toMatchObject({
      source: 'youtube',
      kind: 'plain',
      plainLyrics: latinPlain,
    })
    expect(ovh.calls).toEqual([])
  })

  test('keeps non-Latin LRCLIB plain lyrics when no Latin plain lyrics exist', async () => {
    const service = new LyricsService({
      lrclib: devanagariLrclib(),
      youtube: fakeYouTube(async () => ({
        syncedLines: null,
        plainLyrics: 'दूसरी पंक्ति यहाँ है',
      })),
      jiosaavn: fakeJioSaavn(async () => ({
        trackName: 'Blinding Lights',
        artistName: 'The Weeknd',
        plainLyrics: 'तीसरी पंक्ति यहाँ है',
      })),
      ovh: fakeOvh('चौथी पंक्ति यहाँ है'),
      requestGapMs: 0,
    })

    expect(await service.lookup(videoQuery)).toMatchObject({
      source: 'lrclib',
      kind: 'plain',
      plainLyrics: devanagariPlain,
    })
  })

  test('still prefers synced lyrics in any script over Latin plain lyrics', async () => {
    const jiosaavn = fakeJioSaavn(async () => ({
      trackName: 'Blinding Lights',
      artistName: 'The Weeknd',
      plainLyrics: latinPlain,
    }))
    const service = new LyricsService({
      lrclib: fakeLrclib({
        get: async () =>
          record({
            syncedLyrics: '[00:01.00]प्यार मोहब्बत ज़िंदगी',
            plainLyrics: devanagariPlain,
          }),
      }),
      youtube: null,
      jiosaavn,
      ovh: null,
      requestGapMs: 0,
    })

    const result = await service.lookup(query)
    expect(result).toMatchObject({ source: 'lrclib', kind: 'synced' })
    expect(jiosaavn.calls).toEqual([])
  })
})

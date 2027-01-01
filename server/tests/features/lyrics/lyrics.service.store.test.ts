import { describe, expect, spyOn, test } from 'bun:test'
import { LyricsService } from '../../../src/features/lyrics/lyrics.service'
import type { LyricsStoreLike } from '../../../src/features/lyrics/store/lyrics.store'
import { MemoryLyricsStore } from '../../../src/features/lyrics/store/memory-lyrics.store'
import {
  fakeLrclib,
  fakeOvh,
  lrclibRecord as record,
  songQuery as query,
  songVideoQuery as videoQuery,
} from '../../support/lyrics-fakes'

describe('LyricsService persistent store', () => {
  test('serves later lookups from the persistent store without upstream calls', async () => {
    const store = new MemoryLyricsStore()
    const first = new LyricsService({
      lrclib: fakeLrclib({ get: async () => record() }),
      youtube: null,
      jiosaavn: null,
      ovh: null,
      requestGapMs: 0,
      store,
    })
    const resolved = await first.lookup(videoQuery)
    expect(resolved).toMatchObject({ status: 'found', kind: 'synced', source: 'lrclib' })

    // A fresh service (cold in-memory cache, as after a restart) sharing the
    // store must resolve by search terms at a tolerated duration and by a
    // different videoId without touching any provider.
    const lrclib = fakeLrclib({ get: async () => record({ plainLyrics: 'should not be used' }) })
    const second = new LyricsService({
      lrclib,
      youtube: null,
      jiosaavn: null,
      ovh: fakeOvh('should not be used'),
      requestGapMs: 0,
      store,
    })
    const byTerms = await second.lookup({ ...videoQuery, duration: 201, videoId: '9bZkp7q19f0' })
    expect(byTerms).toEqual(resolved)
    const byVideo = await second.lookup({
      title: 'Wrong Title',
      artist: 'Wrong Artist',
      duration: 999,
      videoId: 'dQw4w9WgXcQ',
    })
    expect(byVideo).toEqual(resolved)
    expect(lrclib.getCalls).toEqual([])
    expect(lrclib.searchCalls).toEqual([])
  })

  test('serves cached not-found from the persistent store', async () => {
    const store = new MemoryLyricsStore()
    const first = new LyricsService({
      lrclib: fakeLrclib(),
      youtube: null,
      jiosaavn: null,
      ovh: fakeOvh(null),
      requestGapMs: 0,
      store,
    })
    expect(await first.lookup(query)).toEqual({ status: 'not-found' })

    const lrclib = fakeLrclib()
    const second = new LyricsService({
      lrclib,
      youtube: null,
      jiosaavn: null,
      ovh: fakeOvh('should not be used'),
      requestGapMs: 0,
      store,
    })
    expect(await second.lookup({ ...query, duration: 215 })).toEqual({ status: 'not-found' })
    expect(lrclib.getCalls).toEqual([])
    expect(lrclib.searchCalls).toEqual([])
  })

  test('falls back to upstream when the store fails', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const failingStore: LyricsStoreLike = {
        get: async () => {
          throw new Error('db down')
        },
        put: async () => {
          throw new Error('db down')
        },
        putNotFound: async () => {
          throw new Error('db down')
        },
      }
      const service = new LyricsService({
        lrclib: fakeLrclib({ get: async () => record() }),
        youtube: null,
        jiosaavn: null,
        ovh: null,
        requestGapMs: 0,
        store: failingStore,
      })

      expect(await service.lookup(query)).toMatchObject({ status: 'found', kind: 'synced' })
    } finally {
      warn.mockRestore()
    }
  })})

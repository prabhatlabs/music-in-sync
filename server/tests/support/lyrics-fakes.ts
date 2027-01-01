import type {
  JioSaavnClientLike,
  LrclibClientLike,
  PlainLyricsClientLike,
  YouTubeLyricsClientLike,
} from '../../src/features/lyrics/lyrics.service'
import type { LrclibRecord, LyricsLookup, TrackCandidate } from '../../src/features/lyrics/domain/types'
import type { JioSaavnLyricsResult } from '../../src/features/lyrics/providers/jiosaavn'
import type { YouTubeLyricsResult } from '../../src/features/lyrics/providers/youtube-music-parser'

export function lrclibRecord(overrides: Partial<LrclibRecord> = {}): LrclibRecord {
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

export const songQuery: LyricsLookup = {
  title: 'Blinding Lights',
  artist: 'The Weeknd',
  duration: 200,
}

export const songVideoQuery: LyricsLookup = {
  ...songQuery,
  videoId: 'dQw4w9WgXcQ',
}

export function fakeLrclib(
  options: {
    get?: (params: TrackCandidate & { duration: number }) => Promise<LrclibRecord | null>
    search?: (params: TrackCandidate) => Promise<LrclibRecord[]>
  } = {},
): LrclibClientLike & {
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

export function fakeOvh(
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

export function fakeJioSaavn(
  handler: (candidate: TrackCandidate) => Promise<JioSaavnLyricsResult | null>,
): JioSaavnClientLike & { calls: TrackCandidate[] } {
  const calls: TrackCandidate[] = []
  return {
    calls,
    async getLyrics(candidate) {
      calls.push(candidate)
      return handler(candidate)
    },
  }
}

export function fakeYouTube(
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

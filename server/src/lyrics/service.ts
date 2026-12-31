import type { LyricsResult } from '@music-in-sync/shared'
import { LyricsUpstreamError } from './errors'
import { LrclibClient } from './lrclib'
import { LyricsOvhClient } from './lyricsOvh'
import {
  buildTrackCandidates,
  selectBestRecords,
  type SelectedPlain,
  type SelectedSynced,
} from './matching'
import type { LrclibRecord, LyricsLookup, TrackCandidate } from './types'
import { YouTubeLyricsClient, type YouTubeLyricsResult } from './youtube'

const DEFAULT_REQUEST_GAP_MS = 250
const DEFAULT_RESULT_TTL_MS = 12 * 60 * 60 * 1000
const DEFAULT_NOT_FOUND_TTL_MS = 10 * 60 * 1000
const DEFAULT_MAX_CACHE_ENTRIES = 500

export interface LrclibClientLike {
  search(params: TrackCandidate): Promise<LrclibRecord[]>
  get(params: TrackCandidate & { duration: number }): Promise<LrclibRecord | null>
}

export interface PlainLyricsClientLike {
  getPlain(artist: string, title: string): Promise<string | null>
}

export interface YouTubeLyricsClientLike {
  getLyrics(videoId: string): Promise<YouTubeLyricsResult | null>
}

export interface LyricsServiceLike {
  lookup(query: LyricsLookup): Promise<LyricsResult>
}

export interface LyricsServiceOptions {
  lrclib?: LrclibClientLike
  /** Set to null to disable the YouTube Music fallback (useful in tests). */
  youtube?: YouTubeLyricsClientLike | null
  /** Set to null to disable the plain-text fallback (useful in tests). */
  ovh?: PlainLyricsClientLike | null
  now?: () => number
  sleep?: (ms: number) => Promise<void>
  random?: () => number
  requestGapMs?: number
  resultTtlMs?: number
  notFoundTtlMs?: number
  maxCacheEntries?: number
}

interface CacheEntry {
  result: LyricsResult
  expiresAt: number
}

function syncedResult(selection: SelectedSynced): LyricsResult {
  return {
    status: 'found',
    kind: 'synced',
    source: 'lrclib',
    trackName: selection.record.trackName,
    artistName: selection.record.artistName,
    syncedLines: selection.syncedLines,
    plainLyrics: selection.plainLyrics,
  }
}

function plainResult(selection: SelectedPlain): LyricsResult {
  return {
    status: 'found',
    kind: 'plain',
    source: 'lrclib',
    trackName: selection.record.trackName,
    artistName: selection.record.artistName,
    plainLyrics: selection.plainLyrics,
  }
}

function instrumentalResult(record: LrclibRecord): LyricsResult {
  return {
    status: 'instrumental',
    source: 'lrclib',
    trackName: record.trackName,
    artistName: record.artistName,
  }
}

function normalizeKeyPart(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase()
}

function cacheKey(query: LyricsLookup): string {
  return `${normalizeKeyPart(query.title)}\u0000${normalizeKeyPart(query.artist)}\u0000${query.duration}\u0000${query.videoId ?? ''}`
}

/**
 * Resolves lyrics preferring LRCLIB synced lyrics, then YouTube Music (timed
 * or plain) for the exact video, then LRCLIB plain lyrics, then YouTube Music
 * plain lyrics, and finally the optional Lyrics.ovh plain fallback. Short-term
 * caching, single-flight lookups, serialized LRCLIB requests, and shared
 * cooldowns honor Retry-After; YouTube failures are a soft miss.
 */
export class LyricsService implements LyricsServiceLike {
  private readonly lrclib: LrclibClientLike
  private readonly youtube: YouTubeLyricsClientLike | null
  private readonly ovh: PlainLyricsClientLike | null
  private readonly now: () => number
  private readonly sleep: (ms: number) => Promise<void>
  private readonly random: () => number
  private readonly requestGapMs: number
  private readonly resultTtlMs: number
  private readonly notFoundTtlMs: number
  private readonly maxCacheEntries: number

  private readonly cache = new Map<string, CacheEntry>()
  private readonly inflight = new Map<string, Promise<LyricsResult>>()
  private queue: Promise<void> = Promise.resolve()
  private lastRequestAt = Number.NEGATIVE_INFINITY
  private cooldownUntil = 0

  constructor(options: LyricsServiceOptions = {}) {
    this.lrclib = options.lrclib ?? new LrclibClient()
    this.youtube = options.youtube === undefined ? new YouTubeLyricsClient() : options.youtube
    this.ovh = options.ovh === undefined ? new LyricsOvhClient() : options.ovh
    this.now = options.now ?? Date.now
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
    this.random = options.random ?? Math.random
    this.requestGapMs = options.requestGapMs ?? DEFAULT_REQUEST_GAP_MS
    this.resultTtlMs = options.resultTtlMs ?? DEFAULT_RESULT_TTL_MS
    this.notFoundTtlMs = options.notFoundTtlMs ?? DEFAULT_NOT_FOUND_TTL_MS
    this.maxCacheEntries = options.maxCacheEntries ?? DEFAULT_MAX_CACHE_ENTRIES
  }

  async lookup(query: LyricsLookup): Promise<LyricsResult> {
    const key = cacheKey(query)
    const cached = this.readCache(key)
    if (cached) return cached

    const pending = this.inflight.get(key)
    if (pending) return pending

    const task = this.resolve(query)
      .then((result) => {
        this.writeCache(key, result)
        return result
      })
      .finally(() => {
        this.inflight.delete(key)
      })

    this.inflight.set(key, task)
    return task
  }

  private async resolve(query: LyricsLookup): Promise<LyricsResult> {
    const candidates = buildTrackCandidates(query.title, query.artist)
    let plainFallback: LyricsResult | null = null
    let instrumentalFallback: LyricsResult | null = null
    const searchCandidates: TrackCandidate[] = []

    // The signature endpoint is the most precise lookup. If it only returns
    // plain lyrics, keep them and still try search for a synced version.
    for (let index = 0; index < candidates.length; index++) {
      const candidate = candidates[index]
      if (!candidate) continue

      let record: LrclibRecord | null
      try {
        record = await this.scheduleLrclib(() =>
          this.lrclib.get({ ...candidate, duration: query.duration }),
        )
      } catch (error) {
        // A second candidate is only an extra chance; keep any usable result
        // or search from the first candidate instead of failing the lookup.
        if (index > 0) break
        throw error
      }

      if (!record) {
        searchCandidates.push(candidate)
        continue
      }

      const selection = selectBestRecords([record], candidate, query.duration)
      if (selection.synced) return syncedResult(selection.synced)
      if (!plainFallback && selection.plain) plainFallback = plainResult(selection.plain)
      if (!instrumentalFallback && selection.instrumental) {
        instrumentalFallback = instrumentalResult(selection.instrumental)
      }
      if (!selection.instrumental) searchCandidates.push(candidate)
    }

    // Rank search results for candidates where the signature missed or only
    // produced plain lyrics, so a synced version can still be found.
    for (let index = 0; index < searchCandidates.length; index++) {
      const candidate = searchCandidates[index]
      if (!candidate) continue

      let records: LrclibRecord[]
      try {
        records = await this.scheduleLrclib(() => this.lrclib.search(candidate))
      } catch (error) {
        // A usable LRCLIB result or a second candidate should not fail just
        // because an extra search attempt hit an upstream error.
        if (plainFallback || instrumentalFallback || index > 0) break
        throw error
      }

      const selection = selectBestRecords(records, candidate, query.duration)
      if (selection.synced) return syncedResult(selection.synced)
      if (!plainFallback && selection.plain) plainFallback = plainResult(selection.plain)
      if (!instrumentalFallback && selection.instrumental) {
        instrumentalFallback = instrumentalResult(selection.instrumental)
      }
    }

    const primary = candidates[0]
    let youtubeSynced: LyricsResult | null = null
    let youtubePlain: LyricsResult | null = null

    // YouTube Music is a best-effort fallback tied to the exact playing
    // video. Failures never break a usable LRCLIB result or the final
    // Lyrics.ovh fallback.
    if (primary && query.videoId && this.youtube && !instrumentalFallback) {
      try {
        const youtube = await this.youtube.getLyrics(query.videoId)
        if (youtube?.syncedLines && youtube.syncedLines.length > 0) {
          youtubeSynced = {
            status: 'found',
            kind: 'synced',
            source: 'youtube',
            trackName: primary.title,
            artistName: primary.artist,
            syncedLines: youtube.syncedLines,
            plainLyrics: youtube.plainLyrics,
          }
        } else if (youtube?.plainLyrics) {
          youtubePlain = {
            status: 'found',
            kind: 'plain',
            source: 'youtube',
            trackName: primary.title,
            artistName: primary.artist,
            plainLyrics: youtube.plainLyrics,
          }
        }
      } catch (error) {
        console.warn(
          '[lyrics] YouTube Music fallback failed:',
          error instanceof Error ? error.message : error,
        )
      }
    }

    if (youtubeSynced) return youtubeSynced
    if (plainFallback) return plainFallback
    if (instrumentalFallback) return instrumentalFallback
    if (youtubePlain) return youtubePlain

    if (primary && this.ovh) {
      try {
        const plainLyrics = await this.ovh.getPlain(primary.artist, primary.title)
        if (plainLyrics) {
          return {
            status: 'found',
            kind: 'plain',
            source: 'lyrics.ovh',
            trackName: primary.title,
            artistName: primary.artist,
            plainLyrics,
          }
        }
      } catch (error) {
        console.warn(
          '[lyrics] Lyrics.ovh fallback failed:',
          error instanceof Error ? error.message : error,
        )
      }
    }

    return { status: 'not-found' }
  }

  /**
   * LRCLIB asks clients to send requests sequentially with a short gap and to
   * honor Retry-After. The queue only covers LRCLIB calls; cached lookups never
   * enter it.
   */
  private scheduleLrclib<T>(operation: () => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      const current = this.now()
      const remainingCooldown = this.cooldownUntil - current
      if (remainingCooldown > 0) {
        throw new LyricsUpstreamError('Lyrics service is cooling down.', {
          status: 429,
          retryAfterSeconds: Math.max(1, Math.ceil(remainingCooldown / 1000)),
        })
      }

      const wait = Math.max(this.cooldownUntil, this.lastRequestAt + this.requestGapMs) - current
      if (wait > 0) await this.sleep(wait)

      const afterWait = this.now()
      const cooldownAfterWait = this.cooldownUntil - afterWait
      if (cooldownAfterWait > 0) {
        throw new LyricsUpstreamError('Lyrics service is cooling down.', {
          status: 429,
          retryAfterSeconds: Math.max(1, Math.ceil(cooldownAfterWait / 1000)),
        })
      }

      this.lastRequestAt = afterWait
      try {
        return await operation()
      } catch (error) {
        if (!(error instanceof LyricsUpstreamError) || error.retryAfterSeconds === undefined) {
          throw error
        }

        const waitSeconds = Math.max(1, error.retryAfterSeconds)
        const jitterSeconds = Math.ceil(waitSeconds * 0.3 * this.random())
        const resumeAt = this.now() + (waitSeconds + jitterSeconds) * 1000
        this.cooldownUntil = Math.max(this.cooldownUntil, resumeAt)

        throw new LyricsUpstreamError(error.message, {
          status: error.status,
          retryAfterSeconds: Math.max(1, Math.ceil((this.cooldownUntil - this.now()) / 1000)),
        })
      }
    }

    const task = this.queue.then(run, run)
    this.queue = task.then(
      () => undefined,
      () => undefined,
    )
    return task
  }

  private readCache(key: string): LyricsResult | null {
    const entry = this.cache.get(key)
    if (!entry) return null
    if (entry.expiresAt <= this.now()) {
      this.cache.delete(key)
      return null
    }
    return entry.result
  }

  private writeCache(key: string, result: LyricsResult): void {
    if (!this.cache.has(key) && this.cache.size >= this.maxCacheEntries) {
      const oldestKey = this.cache.keys().next().value
      if (oldestKey !== undefined) this.cache.delete(oldestKey)
    }

    const ttl = result.status === 'not-found' ? this.notFoundTtlMs : this.resultTtlMs
    this.cache.set(key, { result, expiresAt: this.now() + ttl })
  }
}

export function createLyricsService(options: LyricsServiceOptions = {}): LyricsService {
  return new LyricsService(options)
}

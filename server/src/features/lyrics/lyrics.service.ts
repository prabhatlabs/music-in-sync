import type { LyricsResult } from '@music-in-sync/shared'
import { LYRICS } from '@music-in-sync/shared'
import { LyricsUpstreamError } from './domain/errors'
import { isLatinLyrics } from './domain/lyrics-text'
import {
  selectBestRecords,
  type SelectedPlain,
  type SelectedSynced,
} from './domain/record-selection'
import { buildTrackCandidates } from './domain/track-candidates'
import { JioSaavnClient, type JioSaavnLyricsResult } from './providers/jiosaavn'
import { LrclibClient } from './providers/lrclib'
import { LyricsOvhClient } from './providers/lyrics-ovh'
import { YouTubeLyricsClient } from './providers/youtube-music'
import type { YouTubeLyricsResult } from './providers/youtube-music-parser'
import type { LyricsStoreLike } from './store/lyrics.store'
import type { LrclibRecord, LyricsLookup, MatchedTrack, TrackCandidate } from './domain/types'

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

export interface JioSaavnClientLike {
  getLyrics(
    candidate: TrackCandidate,
    duration: number,
  ): Promise<JioSaavnLyricsResult | null>
}

export interface LyricsServiceLike {
  lookup(query: LyricsLookup): Promise<LyricsResult>
}

export interface LyricsServiceOptions {
  lrclib?: LrclibClientLike
  /** Set to null to disable the YouTube Music fallback (useful in tests). */
  youtube?: YouTubeLyricsClientLike | null
  /** Set to null to disable the JioSaavn fallback (useful in tests). */
  jiosaavn?: JioSaavnClientLike | null
  /** Set to null to disable the plain-text fallback (useful in tests). */
  ovh?: PlainLyricsClientLike | null
  /**
   * Persistent lyrics store checked before the upstream chain and written
   * with matched end results. Null/undefined disables it (in-memory cache
   * only, as before); production wiring passes a Postgres/memory store.
   */
  store?: LyricsStoreLike | null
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

interface Resolution {
  result: LyricsResult
  matched: MatchedTrack | null
}

function lrclibMatched(candidate: TrackCandidate, record: LrclibRecord): MatchedTrack {
  return {
    candidate,
    trackName: record.trackName,
    artistName: record.artistName,
    durationSeconds: record.duration,
  }
}

function plainLyricsOf(result: LyricsResult | null): string | null {
  return result?.status === 'found' && result.kind === 'plain' ? result.plainLyrics : null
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
 * Resolves lyrics preferring synced lyrics first (LRCLIB, then YouTube
 * Music timed lyrics for the exact video, in any script), then Latin-script
 * (English characters) plain lyrics in provider order LRCLIB → JioSaavn →
 * YouTube Music → Lyrics.ovh, then any remaining plain lyrics in the same
 * provider order. An LRCLIB instrumental verdict stops the lookup.
 * Short-term caching, single-flight lookups, serialized LRCLIB requests,
 * and shared cooldowns honor Retry-After; YouTube and JioSaavn failures
 * are soft misses.
 */
export class LyricsService implements LyricsServiceLike {
  private readonly lrclib: LrclibClientLike
  private readonly youtube: YouTubeLyricsClientLike | null
  private readonly jiosaavn: JioSaavnClientLike | null
  private readonly ovh: PlainLyricsClientLike | null
  private readonly store: LyricsStoreLike | null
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
    this.jiosaavn = options.jiosaavn === undefined ? new JioSaavnClient() : options.jiosaavn
    this.ovh = options.ovh === undefined ? new LyricsOvhClient() : options.ovh
    this.store = options.store ?? null
    this.now = options.now ?? Date.now
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
    this.random = options.random ?? Math.random
    this.requestGapMs = options.requestGapMs ?? LYRICS.requestGapMs
    this.resultTtlMs = options.resultTtlMs ?? LYRICS.resultTtlMs
    this.notFoundTtlMs = options.notFoundTtlMs ?? LYRICS.notFoundTtlMs
    this.maxCacheEntries = options.maxCacheEntries ?? LYRICS.maxCacheEntries
  }

  async lookup(query: LyricsLookup): Promise<LyricsResult> {
    const key = cacheKey(query)
    const cached = this.readCache(key)
    if (cached) return cached

    const pending = this.inflight.get(key)
    if (pending) return pending

    const candidates = buildTrackCandidates(query.title, query.artist)
    const task = this.resolveWithStore(query, candidates)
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

  /**
   * Store-aware resolution: persistent store hit/miss short-circuits the
   * upstream chain; otherwise the pipeline resolves and only its matched
   * end result (or a not-found) is written through. Store failures are
   * soft — logged and treated as a miss so lyrics still resolve upstream.
   * Upstream errors propagate unwritten, exactly as before.
   */
  private async resolveWithStore(
    query: LyricsLookup,
    candidates: TrackCandidate[],
  ): Promise<LyricsResult> {
    if (this.store) {
      try {
        const stored = await this.store.get(query, candidates)
        if (stored.outcome === 'hit') return stored.result
        if (stored.outcome === 'miss') return { status: 'not-found' }
      } catch (error) {
        console.warn(
          '[lyrics-store] lookup failed, falling back to upstream:',
          error instanceof Error ? error.message : error,
        )
      }
    }

    const resolution = await this.resolve(query, candidates)

    if (this.store) {
      try {
        if (resolution.matched && resolution.result.status !== 'not-found') {
          await this.store.put(query, resolution.matched, resolution.result)
        } else if (resolution.result.status === 'not-found') {
          await this.store.putNotFound(query)
        }
      } catch (error) {
        console.warn(
          '[lyrics-store] write failed:',
          error instanceof Error ? error.message : error,
        )
      }
    }

    return resolution.result
  }

  private async resolve(query: LyricsLookup, candidates: TrackCandidate[]): Promise<Resolution> {
    let plainFallback: Resolution | null = null
    let instrumentalFallback: Resolution | null = null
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
      if (selection.synced) {
        return {
          result: syncedResult(selection.synced),
          matched: lrclibMatched(candidate, selection.synced.record),
        }
      }
      if (!plainFallback && selection.plain) {
        plainFallback = {
          result: plainResult(selection.plain),
          matched: lrclibMatched(candidate, selection.plain.record),
        }
      }
      if (!instrumentalFallback && selection.instrumental) {
        instrumentalFallback = {
          result: instrumentalResult(selection.instrumental),
          matched: lrclibMatched(candidate, selection.instrumental),
        }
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
      if (selection.synced) {
        return {
          result: syncedResult(selection.synced),
          matched: lrclibMatched(candidate, selection.synced.record),
        }
      }
      if (!plainFallback && selection.plain) {
        plainFallback = {
          result: plainResult(selection.plain),
          matched: lrclibMatched(candidate, selection.plain.record),
        }
      }
      if (!instrumentalFallback && selection.instrumental) {
        instrumentalFallback = {
          result: instrumentalResult(selection.instrumental),
          matched: lrclibMatched(candidate, selection.instrumental),
        }
      }
    }

    const primary = candidates[0]
    let youtubeSynced: Resolution | null = null
    let youtubePlain: Resolution | null = null

    // YouTube Music is a best-effort fallback tied to the exact playing
    // video. Failures never break a usable LRCLIB result or the final
    // Lyrics.ovh fallback.
    if (primary && query.videoId && this.youtube && !instrumentalFallback) {
      try {
        const youtube = await this.youtube.getLyrics(query.videoId)
        const youtubeMatched: MatchedTrack = {
          candidate: primary,
          trackName: primary.title,
          artistName: primary.artist,
          durationSeconds: query.duration,
        }
        if (youtube?.syncedLines && youtube.syncedLines.length > 0) {
          youtubeSynced = {
            result: {
              status: 'found',
              kind: 'synced',
              source: 'youtube',
              trackName: primary.title,
              artistName: primary.artist,
              syncedLines: youtube.syncedLines,
              plainLyrics: youtube.plainLyrics,
            },
            matched: youtubeMatched,
          }
        } else if (youtube?.plainLyrics) {
          youtubePlain = {
            result: {
              status: 'found',
              kind: 'plain',
              source: 'youtube',
              trackName: primary.title,
              artistName: primary.artist,
              plainLyrics: youtube.plainLyrics,
            },
            matched: youtubeMatched,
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

    // An LRCLIB instrumental verdict stops the lookup (keeping any LRCLIB
    // plain fallback already found, as before); no other providers run.
    if (instrumentalFallback) return plainFallback ?? instrumentalFallback

    // Latin-script plain lyrics are the second priority after synced ones.
    // An LRCLIB plain result in Latin script already satisfies that tier,
    // so the remaining providers are only consulted when it is missing or
    // in another script (e.g. Devanagari), which they may beat.
    if (plainFallback && isLatinLyrics(plainLyricsOf(plainFallback.result))) {
      return plainFallback
    }

    // JioSaavn is a plain-only fallback whose failures never break the
    // remaining providers.
    let jiosaavnPlain: Resolution | null = null
    if (this.jiosaavn) {
      for (const candidate of candidates) {
        let jioSaavn: JioSaavnLyricsResult | null
        try {
          jioSaavn = await this.jiosaavn.getLyrics(candidate, query.duration)
        } catch (error) {
          console.warn(
            '[lyrics] JioSaavn fallback failed:',
            error instanceof Error ? error.message : error,
          )
          break
        }
        if (jioSaavn?.plainLyrics) {
          jiosaavnPlain = {
            result: {
              status: 'found',
              kind: 'plain',
              source: 'jiosaavn',
              trackName: jioSaavn.trackName,
              artistName: jioSaavn.artistName,
              plainLyrics: jioSaavn.plainLyrics,
            },
            matched: {
              candidate,
              trackName: jioSaavn.trackName,
              artistName: jioSaavn.artistName,
              durationSeconds:
                jioSaavn.duration && jioSaavn.duration > 0 ? jioSaavn.duration : query.duration,
            },
          }
          break
        }
      }
    }
    if (jiosaavnPlain && isLatinLyrics(plainLyricsOf(jiosaavnPlain.result))) return jiosaavnPlain
    if (youtubePlain && isLatinLyrics(plainLyricsOf(youtubePlain.result))) return youtubePlain

    let ovhPlain: Resolution | null = null
    if (primary && this.ovh) {
      try {
        const plainLyrics = await this.ovh.getPlain(primary.artist, primary.title)
        if (plainLyrics) {
          ovhPlain = {
            result: {
              status: 'found',
              kind: 'plain',
              source: 'lyrics.ovh',
              trackName: primary.title,
              artistName: primary.artist,
              plainLyrics,
            },
            matched: {
              candidate: primary,
              trackName: primary.title,
              artistName: primary.artist,
              durationSeconds: query.duration,
            },
          }
        }
      } catch (error) {
        console.warn(
          '[lyrics] Lyrics.ovh fallback failed:',
          error instanceof Error ? error.message : error,
        )
      }
    }
    if (ovhPlain && isLatinLyrics(plainLyricsOf(ovhPlain.result))) return ovhPlain

    // No Latin-script plain lyrics: fall back in provider order.
    return (
      plainFallback ??
      jiosaavnPlain ??
      youtubePlain ??
      ovhPlain ?? { result: { status: 'not-found' }, matched: null }
    )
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
        const jitterSeconds = Math.ceil(waitSeconds * LYRICS.retryJitterRatio * this.random())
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

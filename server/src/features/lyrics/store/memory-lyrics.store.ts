import type { LyricsResult } from '@music-in-sync/shared'
import { LYRICS } from '@music-in-sync/shared'
import {
  buildExpandedSearchKeys,
  buildMissSearchKeys,
  candidateSearchKeys,
  missLookupKey,
  parseStoredLyricsResult,
  resultKind,
  serializeLyricsResult,
  type LyricsStoreLike,
  type StoredLookup,
} from './lyrics.store'
import type { LyricsLookup, MatchedTrack, TrackCandidate } from '../domain/types'

interface MemoryEntry {
  payload: string
  kind: 'synced' | 'plain' | 'instrumental'
  anchorDurationSeconds: number
}

function selectBestEntry(entries: MemoryEntry[], queryDuration: number): MemoryEntry | null {
  const byDelta = (a: MemoryEntry, b: MemoryEntry) =>
    Math.abs(a.anchorDurationSeconds - queryDuration) -
    Math.abs(b.anchorDurationSeconds - queryDuration)
  const syncedValid = entries
    .filter(
      (entry) =>
        entry.kind === 'synced' &&
        Math.abs(entry.anchorDurationSeconds - queryDuration) <= LYRICS.syncDurationToleranceS,
    )
    .sort(byDelta)
  if (syncedValid[0]) return syncedValid[0]
  return entries.filter((entry) => entry.kind !== 'synced').sort(byDelta)[0] ?? null
}

export interface MemoryLyricsStoreOptions {
  now?: () => number
  missTtlMs?: number
  maxEntries?: number
}

/**
 * In-memory LyricsStore with the same expanded-key semantics as Postgres.
 * Used when no database is configured and in tests. Entries never expire
 * (except misses, by TTL), mirroring the persistent store.
 */
export class MemoryLyricsStore implements LyricsStoreLike {
  private readonly now: () => number
  private readonly missTtlMs: number
  private readonly maxEntries: number
  private readonly byVideo = new Map<string, MemoryEntry>()
  private readonly bySearch = new Map<string, MemoryEntry[]>()
  private readonly misses = new Map<string, number>()

  constructor(options: MemoryLyricsStoreOptions = {}) {
    this.now = options.now ?? Date.now
    this.missTtlMs = options.missTtlMs ?? LYRICS.notFoundTtlMs
    this.maxEntries = options.maxEntries ?? 5000
  }

  async get(query: LyricsLookup, candidates: TrackCandidate[]): Promise<StoredLookup> {
    if (query.videoId) {
      const entry = this.byVideo.get(query.videoId)
      if (entry) {
        const result = parseStoredLyricsResult(entry.payload)
        if (result) return { outcome: 'hit', result }
      }
    }

    const keys = candidateSearchKeys(query, candidates)
    for (const key of keys) {
      const entries = this.bySearch.get(key.searchKey)
      if (!entries) continue
      const best = selectBestEntry(entries, query.duration)
      if (!best) continue
      const result = parseStoredLyricsResult(best.payload)
      if (result) return { outcome: 'hit', result }
    }

    const missKey = missLookupKey(query)
    const expiresAt = this.misses.get(missKey)
    if (expiresAt !== undefined) {
      if (expiresAt > this.now()) return { outcome: 'miss' }
      this.misses.delete(missKey)
    }

    return { outcome: 'none' }
  }

  async put(query: LyricsLookup, matched: MatchedTrack, result: LyricsResult): Promise<void> {
    const entry: MemoryEntry = {
      payload: serializeLyricsResult(result),
      kind: resultKind(result),
      anchorDurationSeconds:
        Number.isFinite(matched.durationSeconds) && matched.durationSeconds > 0
          ? Math.round(matched.durationSeconds)
          : query.duration,
    }

    if (query.videoId && !this.byVideo.has(query.videoId)) {
      this.byVideo.set(query.videoId, entry)
      this.prune(this.byVideo)
    }

    for (const key of buildExpandedSearchKeys(query, matched, result)) {
      const list = this.bySearch.get(key.searchKey) ?? []
      const duplicate = list.some(
        (existing) =>
          existing.payload === entry.payload &&
          existing.anchorDurationSeconds === entry.anchorDurationSeconds,
      )
      if (!duplicate) list.push(entry)
      this.bySearch.set(key.searchKey, list)
    }
    this.prune(this.bySearch)
  }

  async putNotFound(query: LyricsLookup): Promise<void> {
    const expiresAt = this.now() + this.missTtlMs
    for (const key of buildMissSearchKeys(query)) {
      const existing = this.misses.get(key.searchKey)
      this.misses.set(key.searchKey, existing === undefined ? expiresAt : Math.max(existing, expiresAt))
    }
    this.prune(this.misses)
  }

  private prune(map: Map<string, unknown>): void {
    while (map.size > this.maxEntries) {
      const oldest = map.keys().next().value
      if (oldest === undefined) break
      map.delete(oldest)
    }
  }
}

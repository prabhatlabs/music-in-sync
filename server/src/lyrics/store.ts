import { createHash } from 'node:crypto'
import type { LyricsResult, LyricsSource } from '@music-in-sync/shared'
import { LYRICS } from '@music-in-sync/shared'
import { normalizeArtistKey, normalizeTitleKey } from './matching'
import type { LyricsLookup, MatchedTrack, TrackCandidate } from './types'

/** Version of the stored LyricsResult JSON shape. Bump on incompatible changes. */
export const LYRICS_PAYLOAD_VERSION = 1

export type StoredLookup =
  | { outcome: 'hit'; result: LyricsResult }
  | { outcome: 'miss' }
  | { outcome: 'none' }

export interface LyricsStoreLike {
  get(query: LyricsLookup, candidates: TrackCandidate[]): Promise<StoredLookup>
  put(query: LyricsLookup, matched: MatchedTrack, result: LyricsResult): Promise<void>
  putNotFound(query: LyricsLookup): Promise<void>
}

export interface StoredSearchKey {
  searchKey: string
  titleKey: string
  artistKey: string
  durationSeconds: number
}

export function hashSearchKey(titleKey: string, artistKey: string, durationSeconds: number): string {
  return createHash('sha256')
    .update(`${titleKey}\u0000${artistKey}\u0000${durationSeconds}`)
    .digest('hex')
}

export function serializeLyricsResult(result: LyricsResult): string {
  return JSON.stringify(result)
}

export function hashLyricsPayload(payload: string): string {
  return createHash('sha256').update(payload).digest('hex')
}

const SOURCES = new Set<string>(['lrclib', 'jiosaavn', 'youtube', 'lyrics.ovh'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Parse and shape-check a stored payload string. Returns null for anything
 * unreadable or unexpected so callers treat the row as a cache miss instead
 * of failing the request.
 */
export function parseStoredLyricsResult(payload: string): LyricsResult | null {
  let data: unknown
  try {
    data = JSON.parse(payload)
  } catch {
    return null
  }
  if (!isRecord(data)) return null

  const source = typeof data.source === 'string' && SOURCES.has(data.source) ? (data.source as LyricsSource) : null
  const trackName = typeof data.trackName === 'string' ? data.trackName : null
  const artistName = typeof data.artistName === 'string' ? data.artistName : null

  if (data.status === 'not-found') return { status: 'not-found' }

  if (data.status === 'instrumental') {
    if (!source || !trackName || !artistName) return null
    return { status: 'instrumental', source, trackName, artistName }
  }

  if (data.status !== 'found' || !source || !trackName || !artistName) return null

  if (data.kind === 'plain') {
    if (typeof data.plainLyrics !== 'string' || data.plainLyrics.length === 0) return null
    return { status: 'found', kind: 'plain', source, trackName, artistName, plainLyrics: data.plainLyrics }
  }

  if (data.kind === 'synced') {
    if (!Array.isArray(data.syncedLines)) return null
    if (!(typeof data.plainLyrics === 'string' || data.plainLyrics === null)) return null
    const syncedLines: { timeMs: number; text: string }[] = []
    for (const line of data.syncedLines) {
      if (!isRecord(line)) return null
      if (typeof line.timeMs !== 'number' || !Number.isFinite(line.timeMs) || line.timeMs < 0) return null
      if (typeof line.text !== 'string') return null
      syncedLines.push({ timeMs: line.timeMs, text: line.text })
    }
    return {
      status: 'found',
      kind: 'synced',
      source,
      trackName,
      artistName,
      syncedLines,
      plainLyrics: data.plainLyrics,
    }
  }

  return null
}

function resultKind(result: LyricsResult): 'synced' | 'plain' | 'instrumental' {
  return result.status === 'found' ? result.kind : 'instrumental'
}

function loadSpelling(
  into: Map<string, { titleKey: string; artistKey: string }>,
  title: string,
  artist: string,
): void {
  const titleKey = normalizeTitleKey(title)
  const artistKey = normalizeArtistKey(artist)
  if (!titleKey || !artistKey) return
  const id = `${titleKey}\u0000${artistKey}`
  if (!into.has(id)) into.set(id, { titleKey, artistKey })
}

// Lookup routes reject durations outside 1..3600, so expanded keys only need
// to cover that window (video aliases cover the video itself regardless).
const LYRICS_LIMITS_MAX_DURATION = 3600

function durationsAround(center: number, windowSeconds: number, into: Set<number>): void {
  const lo = Math.max(1, Math.round(center) - windowSeconds)
  const hi = Math.min(LYRICS_LIMITS_MAX_DURATION, Math.round(center) + windowSeconds)
  for (let duration = lo; duration <= hi; duration++) into.add(duration)
}

/**
 * Durations a stored result may be served for, expanded at write time so
 * reads stay a single exact-key probe. Synced: matched-record anchor ± the
 * sync tolerance (the same gate the pipeline applied). Plain/instrumental:
 * anchor ± plain window union observed query ± plain window.
 */
export function expandedDurations(
  kind: 'synced' | 'plain' | 'instrumental',
  anchorDurationSeconds: number,
  observedDurationSeconds: number,
): number[] {
  const into = new Set<number>()
  const anchor = Number.isFinite(anchorDurationSeconds) && anchorDurationSeconds > 0
    ? anchorDurationSeconds
    : observedDurationSeconds
  if (kind === 'synced') {
    durationsAround(anchor, LYRICS.syncDurationToleranceS, into)
  } else {
    durationsAround(anchor, LYRICS.plainDurationWindowS, into)
    durationsAround(observedDurationSeconds, LYRICS.plainDurationWindowS, into)
  }
  return [...into].sort((a, b) => a - b)
}

function buildKeys(
  spellings: { titleKey: string; artistKey: string }[],
  durations: number[],
): StoredSearchKey[] {
  const keys: StoredSearchKey[] = []
  const seen = new Set<string>()
  for (const { titleKey, artistKey } of spellings) {
    for (const durationSeconds of durations) {
      const searchKey = hashSearchKey(titleKey, artistKey, durationSeconds)
      if (seen.has(searchKey)) continue
      seen.add(searchKey)
      keys.push({ searchKey, titleKey, artistKey, durationSeconds })
    }
  }
  return keys
}

/** Exact probe keys for an incoming query (one per candidate, in order). */
export function candidateSearchKeys(
  query: LyricsLookup,
  candidates: TrackCandidate[],
): StoredSearchKey[] {
  const spellings = new Map<string, { titleKey: string; artistKey: string }>()
  for (const candidate of candidates) loadSpelling(spellings, candidate.title, candidate.artist)
  return buildKeys([...spellings.values()], [query.duration])
}

/** All keys a matched result is stored under (spellings × tolerated durations). */
export function buildExpandedSearchKeys(
  query: LyricsLookup,
  matched: MatchedTrack,
  result: LyricsResult,
): StoredSearchKey[] {
  const spellings = new Map<string, { titleKey: string; artistKey: string }>()
  loadSpelling(spellings, query.title, query.artist)
  loadSpelling(spellings, matched.candidate.title, matched.candidate.artist)
  loadSpelling(spellings, matched.trackName, matched.artistName)
  return buildKeys(
    [...spellings.values()],
    expandedDurations(resultKind(result), matched.durationSeconds, query.duration),
  )
}

/**
 * Negative-cache keys for a not-found query (observed duration ± plain
 * window). Deliberately keyed on the raw query only, not candidates: a
 * miss is a verdict on the whole query (all candidates/providers tried),
 * so a candidate-level miss could wrongly shortcut a later query whose
 * other candidate would have matched.
 */
export function buildMissSearchKeys(query: LyricsLookup): StoredSearchKey[] {
  const spellings = new Map<string, { titleKey: string; artistKey: string }>()
  loadSpelling(spellings, query.title, query.artist)
  const durations = new Set<number>()
  durationsAround(query.duration, LYRICS.plainDurationWindowS, durations)
  return buildKeys([...spellings.values()], [...durations].sort((a, b) => a - b))
}

/** Exact negative-cache probe key for an incoming query. */
export function missLookupKey(query: LyricsLookup): string {
  return hashSearchKey(normalizeTitleKey(query.title), normalizeArtistKey(query.artist), query.duration)
}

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

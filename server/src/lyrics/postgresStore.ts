import postgres from 'postgres'
import type { LyricsResult } from '@music-in-sync/shared'
import { LYRICS } from '@music-in-sync/shared'
import { getDatabaseUrl } from '../config'
import { normalizeArtistKey, normalizeTitleKey } from './matching'
import {
  buildExpandedSearchKeys,
  buildMissSearchKeys,
  candidateSearchKeys,
  hashLyricsPayload,
  LYRICS_PAYLOAD_VERSION,
  missLookupKey,
  MemoryLyricsStore,
  parseStoredLyricsResult,
  serializeLyricsResult,
  type LyricsStoreLike,
  type StoredLookup,
  type StoredSearchKey,
} from './store'
import type { LyricsLookup, MatchedTrack, TrackCandidate } from './types'

type Sql = postgres.Sql

export interface PostgresLyricsStoreOptions {
  /** Existing client to reuse (tests/migrations). Store will not close it. */
  client?: Sql
  now?: () => number
  missTtlMs?: number
  maxConnections?: number
}

async function batchInsertSearchKeys(
  sql: Sql,
  table: 'track_search_keys' | 'lyrics_misses',
  keys: StoredSearchKey[],
  trackId: string | null,
  expiresAt: Date | null,
): Promise<void> {
  for (let start = 0; start < keys.length; start += 100) {
    const chunk = keys.slice(start, start + 100)
    if (chunk.length === 0) continue
    const params: unknown[] = []
    const groups = chunk.map((key) => {
      const base = params.length
      params.push(key.searchKey, key.titleKey, key.artistKey, key.durationSeconds)
      if (table === 'track_search_keys') {
        params.push(trackId)
        return `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5})`
      }
      params.push(expiresAt)
      return `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5})`
    })
    if (table === 'track_search_keys') {
      await sql.unsafe(
        `INSERT INTO track_search_keys (search_key, normalized_title, normalized_artist, duration_seconds, track_id)
         VALUES ${groups.join(',')}
         ON CONFLICT (search_key, track_id) DO NOTHING`,
        params as never[],
      )
    } else {
      await sql.unsafe(
        `INSERT INTO lyrics_misses (search_key, normalized_title, normalized_artist, duration_seconds, expires_at)
         VALUES ${groups.join(',')}
         ON CONFLICT (search_key) DO UPDATE
           SET expires_at = GREATEST(lyrics_misses.expires_at, EXCLUDED.expires_at)`,
        params as never[],
      )
    }
  }
}

function firstId(rows: unknown[]): string | null {
  const row = rows[0]
  if (typeof row !== 'object' || row === null) return null
  const id = (row as Record<string, unknown>).id
  return typeof id === 'string' && id.length > 0 ? id : null
}

/**
 * Postgres (Neon) lyrics store.
 *
 * Read path is a single round-trip: one statement whose branches probe the
 * track_videos primary key by video_id and the track_search_keys primary
 * key by the exact (pre-expanded) candidate keys, prioritized
 * video > search > cached miss. Duration tolerance lives in the keys
 * written at put() time, so reads never scan or sort versions.
 *
 * Only the processed LyricsResult JSON is stored (lyrics.payload TEXT).
 */
export class PostgresLyricsStore implements LyricsStoreLike {
  private readonly sql: Sql
  private readonly ownsClient: boolean
  private readonly now: () => number
  private readonly missTtlMs: number

  constructor(url: string, options?: PostgresLyricsStoreOptions)
  constructor(options?: PostgresLyricsStoreOptions)
  constructor(urlOrOptions?: string | PostgresLyricsStoreOptions, maybeOptions?: PostgresLyricsStoreOptions) {
    const options: PostgresLyricsStoreOptions =
      typeof urlOrOptions === 'string' ? { ...(maybeOptions ?? {}) } : (urlOrOptions ?? {})
    if (options.client) {
      this.sql = options.client
      this.ownsClient = false
    } else {
      const url = typeof urlOrOptions === 'string' ? urlOrOptions : getDatabaseUrl()
      if (!url) throw new Error('PostgresLyricsStore requires a database URL (DB env).')
      this.sql = postgres(url, {
        max: options.maxConnections ?? 5,
        idle_timeout: 20,
        connect_timeout: 10,
        // Neon's pooled endpoint runs in transaction mode; prepared
        // statements are not supported through the pooler.
        prepare: false,
      })
      this.ownsClient = true
    }
    this.now = options.now ?? Date.now
    this.missTtlMs = options.missTtlMs ?? LYRICS.notFoundTtlMs
  }

  async get(query: LyricsLookup, candidates: TrackCandidate[]): Promise<StoredLookup> {
    const keys = candidateSearchKeys(query, candidates).map((key) => key.searchKey)
    const rows = (await this.sql.unsafe(
      `WITH video_hit AS (
         SELECT l.payload AS payload, 0 AS priority
         FROM track_videos v
         JOIN tracks t ON t.id = v.track_id
         JOIN lyrics l ON l.id = t.lyrics_id
         WHERE v.video_id = $1
         LIMIT 1
       ), search_hits AS (
         -- Lateral joins force per-key PK probes (no hash/seq scans over
         -- tracks at any table size); candidate order is the unnest ordinal.
         SELECT l.payload AS payload,
                l.kind AS kind,
                u.candidate_priority AS candidate_priority,
                abs(t.duration_seconds - $3) AS delta
         FROM unnest($2::text[]) WITH ORDINALITY AS u(search_key, candidate_priority)
         CROSS JOIN LATERAL (
           SELECT * FROM track_search_keys k WHERE k.search_key = u.search_key
         ) k
         CROSS JOIN LATERAL (
           SELECT * FROM tracks t WHERE t.id = k.track_id
         ) t
         CROSS JOIN LATERAL (
           SELECT * FROM lyrics l WHERE l.id = t.lyrics_id
         ) l
       ), ranked_search AS (
         SELECT payload, 1 AS priority
         FROM search_hits
         WHERE kind IS DISTINCT FROM 'synced' OR delta <= $4
         ORDER BY candidate_priority ASC,
                  CASE WHEN kind = 'synced' THEN 0 ELSE 1 END ASC,
                  delta ASC
         LIMIT 1
       ), miss_hit AS (
         SELECT NULL::text AS payload, 2 AS priority
         FROM unnest($5::text[]) AS u(search_key)
         CROSS JOIN LATERAL (
           SELECT 1 FROM lyrics_misses m
           WHERE m.search_key = u.search_key AND m.expires_at > now()
         ) m
         LIMIT 1
       )
       SELECT payload, priority FROM video_hit
       UNION ALL
       SELECT payload, priority FROM ranked_search
       UNION ALL
       SELECT payload, priority FROM miss_hit
       ORDER BY priority ASC
       LIMIT 1`,
      [
        query.videoId ?? '',
        keys,
        query.duration,
        LYRICS.syncDurationToleranceS,
        [missLookupKey(query)],
      ] as never[],
    )) as unknown as Array<{ payload: string | null; priority: number }>

    const row = rows[0]
    if (!row) return { outcome: 'none' }
    if (row.priority === 2) return { outcome: 'miss' }
    if (typeof row.payload !== 'string') return { outcome: 'none' }
    const result = parseStoredLyricsResult(row.payload)
    if (!result) {
      console.warn('[lyrics-store] ignoring unreadable stored payload')
      return { outcome: 'none' }
    }
    return { outcome: 'hit', result }
  }

  async put(query: LyricsLookup, matched: MatchedTrack, result: LyricsResult): Promise<void> {
    if (result.status === 'not-found') return
    const payload = serializeLyricsResult(result)
    const contentHash = hashLyricsPayload(payload)
    const kind = result.status === 'found' ? result.kind : null
    const anchorDuration =
      Number.isFinite(matched.durationSeconds) && matched.durationSeconds > 0
        ? Math.round(matched.durationSeconds)
        : query.duration
    const canonicalTitle = matched.trackName?.trim() ? matched.trackName : query.title
    const canonicalArtist = matched.artistName?.trim() ? matched.artistName : query.artist
    const titleKey = normalizeTitleKey(canonicalTitle) || normalizeTitleKey(query.title)
    const artistKey = normalizeArtistKey(canonicalArtist) || normalizeArtistKey(query.artist)
    const searchKeys = buildExpandedSearchKeys(query, matched, result)

    await this.sql.begin(async (tx) => {
      const insertedLyrics = (await tx.unsafe(
        `INSERT INTO lyrics (content_hash, payload, payload_version, status, kind, source)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (content_hash) DO NOTHING
         RETURNING id`,
        [contentHash, payload, LYRICS_PAYLOAD_VERSION, result.status, kind, result.source] as never[],
      )) as unknown[]
      let lyricsId = firstId(insertedLyrics)
      if (!lyricsId) {
        const existing = (await tx.unsafe(
          'SELECT id FROM lyrics WHERE content_hash = $1',
          [contentHash] as never[],
        )) as unknown[]
        lyricsId = firstId(existing)
      }
      if (!lyricsId) throw new Error('lyrics payload insert returned no id')

      const insertedTrack = (await tx.unsafe(
        `INSERT INTO tracks
           (canonical_title, canonical_artist, normalized_title, normalized_artist, duration_seconds, lyrics_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (normalized_title, normalized_artist, duration_seconds) DO NOTHING
         RETURNING id`,
        [canonicalTitle, canonicalArtist, titleKey, artistKey, anchorDuration, lyricsId] as never[],
      )) as unknown[]
      let trackId = firstId(insertedTrack)
      if (!trackId) {
        const existing = (await tx.unsafe(
          `SELECT id FROM tracks
           WHERE normalized_title = $1 AND normalized_artist = $2 AND duration_seconds = $3`,
          [titleKey, artistKey, anchorDuration] as never[],
        )) as unknown[]
        trackId = firstId(existing)
      }
      if (!trackId) throw new Error('track insert returned no id')

      if (searchKeys.length > 0) {
        // TransactionSql shares unsafe() with Sql; the cast only bridges the types.
        await batchInsertSearchKeys(tx as unknown as Sql, 'track_search_keys', searchKeys, trackId, null)
      }

      if (query.videoId) {
        await tx.unsafe(
          `INSERT INTO track_videos
             (video_id, track_id, observed_title, observed_artist, observed_duration_seconds)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (video_id) DO NOTHING`,
          [query.videoId, trackId, query.title, query.artist, query.duration] as never[],
        )
      }
    })
  }

  async putNotFound(query: LyricsLookup): Promise<void> {
    const keys = buildMissSearchKeys(query)
    if (keys.length === 0) return
    const expiresAt = new Date(this.now() + this.missTtlMs)
    await batchInsertSearchKeys(this.sql, 'lyrics_misses', keys, null, expiresAt)
  }

  async close(): Promise<void> {
    if (this.ownsClient) await this.sql.end()
  }
}

/**
 * Build the production lyrics store from env: Postgres when DB is set,
 * otherwise the in-memory store (same semantics, lost on restart).
 */
export function createLyricsStore(): LyricsStoreLike {
  const url = getDatabaseUrl()
  if (!url) {
    console.log('[lyrics-store] DB not configured — using in-memory lyrics store')
    return new MemoryLyricsStore()
  }
  console.log('[lyrics-store] connected to Postgres — lyrics persist across restarts')
  return new PostgresLyricsStore(url)
}

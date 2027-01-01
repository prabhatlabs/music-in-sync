import { describe, expect, test } from 'bun:test'
import type { LyricsResult } from '@music-in-sync/shared'
import { normalizeTitleKey } from '../../src/features/lyrics/domain/track-matching'
import { PostgresLyricsStore } from '../../src/features/lyrics/store/postgres-lyrics.store'
import { serializeLyricsResult } from '../../src/features/lyrics/store/lyrics.store'
import { createPostgresClient } from '../../src/infra/db/client'

// Integration test against a real Postgres/Neon database. Run the migration
// first (bun run db:migrate), then set LYRICS_TEST_DATABASE_URL to enable.
const url = process.env.LYRICS_TEST_DATABASE_URL
const describeIfUrl = url ? describe : describe.skip

describeIfUrl('PostgresLyricsStore (integration)', () => {
  test('puts and gets by videoId and by expanded search keys', async () => {
    const suffix = `${Date.now()}${Math.floor(Math.random() * 100000)}`
    const title = `Store Test Song ${suffix}`
    const artist = `Store Test Artist ${suffix}`
    const videoId = `${suffix}abcde`.slice(0, 11).padEnd(11, 'x')
    const result: LyricsResult = {
      status: 'found',
      kind: 'synced',
      source: 'lrclib',
      trackName: title,
      artistName: artist,
      syncedLines: [{ timeMs: 1000, text: 'Integration synced line' }],
      plainLyrics: 'Integration synced line',
    }
    const sql = createPostgresClient(url as string, { maxConnections: 1 })
    const store = new PostgresLyricsStore({ client: sql })
    try {
      await store.put(
        { title, artist, duration: 202, videoId },
        {
          candidate: { title, artist },
          trackName: title,
          artistName: artist,
          durationSeconds: 200,
        },
        result,
      )

      // By videoId, regardless of terms/duration.
      expect(
        await store.get({ title: 'Other', artist: 'Other', duration: 999, videoId }, [
          { title: 'Other', artist: 'Other' },
        ]),
      ).toEqual({ outcome: 'hit', result })

      // By search terms within the synced ±2s expansion window.
      expect(
        await store.get({ title, artist, duration: 198 }, [{ title, artist }]),
      ).toEqual({ outcome: 'hit', result })
      expect(
        await store.get({ title, artist, duration: 203 }, [{ title, artist }]),
      ).toEqual({ outcome: 'none' })

      // Negative cache.
      await store.putNotFound({ title: `${title} Missing`, artist, duration: 200 })
      expect(
        await store.get({ title: `${title} Missing`, artist, duration: 215 }, [
          { title: `${title} Missing`, artist },
        ]),
      ).toEqual({ outcome: 'miss' })
    } finally {
      await sql.unsafe('DELETE FROM tracks WHERE normalized_title = $1', [
        normalizeTitleKey(title),
      ] as never[])
      await sql.unsafe('DELETE FROM lyrics WHERE payload = $1', [
        serializeLyricsResult(result),
      ] as never[])
      await sql.end()
    }
  })
})

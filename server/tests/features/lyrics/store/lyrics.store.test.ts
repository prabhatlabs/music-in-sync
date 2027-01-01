import { describe, expect, test } from 'bun:test'
import type { LyricsResult } from '@music-in-sync/shared'
import type { LyricsLookup, MatchedTrack } from '../../../../src/features/lyrics/domain/types'
import { expandedDurations, parseStoredLyricsResult } from '../../../../src/features/lyrics/store/lyrics.store'
import { MemoryLyricsStore } from '../../../../src/features/lyrics/store/memory-lyrics.store'

const synced: LyricsResult = {
  status: 'found',
  kind: 'synced',
  source: 'lrclib',
  trackName: 'Blinding Lights',
  artistName: 'The Weeknd',
  syncedLines: [{ timeMs: 1000, text: 'Synced lyrics' }],
  plainLyrics: 'Synced lyrics',
}

const plain: LyricsResult = {
  status: 'found',
  kind: 'plain',
  source: 'lrclib',
  trackName: 'Blinding Lights',
  artistName: 'The Weeknd',
  plainLyrics: 'Plain lyrics',
}

const syncedQuery: LyricsLookup = {
  title: 'Blinding Lights',
  artist: 'The Weeknd',
  duration: 202,
  videoId: 'dQw4w9WgXcQ',
}

const syncedMatch: MatchedTrack = {
  candidate: { title: 'Blinding Lights', artist: 'The Weeknd' },
  trackName: 'Blinding Lights',
  artistName: 'The Weeknd',
  durationSeconds: 200,
}

const candidates = [{ title: 'Blinding Lights', artist: 'The Weeknd' }]

describe('expandedDurations', () => {
  test('synced expands to the matched-record tolerance window only', () => {
    expect(expandedDurations('synced', 200, 202)).toEqual([198, 199, 200, 201, 202])
  })

  test('plain expands around both anchor and observed durations', () => {
    const durations = expandedDurations('plain', 200, 210)
    expect(durations[0]).toBe(170)
    expect(durations).toContain(200)
    expect(durations).toContain(210)
    expect(durations).toContain(240)
    expect(durations).not.toContain(241)
    expect(durations).not.toContain(169)
  })
})

describe('MemoryLyricsStore', () => {
  test('serves by videoId regardless of later title/duration', async () => {
    const store = new MemoryLyricsStore()
    await store.put(syncedQuery, syncedMatch, synced)

    const hit = await store.get(
      { title: 'Unrelated', artist: 'Someone Else', duration: 999, videoId: 'dQw4w9WgXcQ' },
      [{ title: 'Unrelated', artist: 'Someone Else' }],
    )
    expect(hit).toEqual({ outcome: 'hit', result: synced })
  })

  test('serves by search terms within the synced tolerance window only', async () => {
    const store = new MemoryLyricsStore()
    await store.put(syncedQuery, syncedMatch, synced)

    expect(
      await store.get({ title: 'Blinding Lights', artist: 'The Weeknd', duration: 198 }, candidates),
    ).toEqual({ outcome: 'hit', result: synced })
    expect(
      await store.get({ title: 'Blinding Lights', artist: 'The Weeknd', duration: 203 }, candidates),
    ).toEqual({ outcome: 'none' })
  })

  test('plain results serve across the wider plain window', async () => {
    const store = new MemoryLyricsStore()
    await store.put(syncedQuery, syncedMatch, plain)

    expect(
      await store.get({ title: 'Blinding Lights', artist: 'The Weeknd', duration: 230 }, candidates),
    ).toEqual({ outcome: 'hit', result: plain })
    expect(
      await store.get({ title: 'Blinding Lights', artist: 'The Weeknd', duration: 241 }, candidates),
    ).toEqual({ outcome: 'none' })
  })

  test('cached misses expire by TTL', async () => {
    let now = 1000
    const store = new MemoryLyricsStore({ now: () => now, missTtlMs: 500 })
    await store.putNotFound({ title: 'Nope', artist: 'Nobody', duration: 200 })

    expect(
      await store.get({ title: 'Nope', artist: 'Nobody', duration: 215 }, [
        { title: 'Nope', artist: 'Nobody' },
      ]),
    ).toEqual({ outcome: 'miss' })

    now += 501
    expect(
      await store.get({ title: 'Nope', artist: 'Nobody', duration: 215 }, [
        { title: 'Nope', artist: 'Nobody' },
      ]),
    ).toEqual({ outcome: 'none' })
  })
})

describe('parseStoredLyricsResult', () => {
  test('round-trips valid payloads', () => {
    expect(parseStoredLyricsResult(JSON.stringify(synced))).toEqual(synced)
    expect(parseStoredLyricsResult(JSON.stringify(plain))).toEqual(plain)
    expect(parseStoredLyricsResult('{"status":"not-found"}')).toEqual({ status: 'not-found' })
  })

  test('rejects invalid payloads', () => {
    expect(parseStoredLyricsResult('not json')).toBeNull()
    expect(parseStoredLyricsResult('{"status":"found","kind":"synced"}')).toBeNull()
    expect(parseStoredLyricsResult('{"status":"bogus"}')).toBeNull()
  })
})

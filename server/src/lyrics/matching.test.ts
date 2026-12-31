import { describe, expect, test } from 'bun:test'
import {
  buildTrackCandidates,
  cleanArtist,
  cleanTitle,
  selectBestRecords,
} from './matching'
import { LYRICS } from '@music-in-sync/shared'
import type { LrclibRecord } from './types'

function record(overrides: Partial<LrclibRecord> = {}): LrclibRecord {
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

describe('metadata normalization', () => {
  test('cleanTitle strips noisy decorations but keeps meaningful versions', () => {
    expect(cleanTitle('Blinding Lights (Official Video)')).toBe('Blinding Lights')
    expect(cleanTitle('Blinding Lights [Official Lyric Video]')).toBe('Blinding Lights')
    expect(cleanTitle('Blinding Lights - Official Audio')).toBe('Blinding Lights')
    expect(cleanTitle('Song (feat. Guest) (Official Video)')).toBe('Song')
    expect(cleanTitle('Song (Live at Wembley)')).toBe('Song (Live at Wembley)')
    expect(cleanTitle('Song (Acoustic Version)')).toBe('Song (Acoustic Version)')
    expect(cleanTitle('Song (Remix)')).toBe('Song (Remix)')
    expect(cleanTitle('Song &amp; Other')).toBe('Song & Other')
  })

  test('cleanArtist strips Topic and VEVO channel suffixes', () => {
    expect(cleanArtist('The Weeknd - Topic')).toBe('The Weeknd')
    expect(cleanArtist('TheWeekndVEVO')).toBe('The Weeknd')
    expect(cleanArtist('AdeleVEVO')).toBe('Adele')
    expect(cleanArtist('Taylor Swift')).toBe('Taylor Swift')
  })

  test('buildTrackCandidates splits Artist - Title and keeps a channel candidate', () => {
    expect(
      buildTrackCandidates('The Weeknd - Blinding Lights (Official Video)', 'TheWeekndVEVO'),
    ).toEqual([
      { title: 'Blinding Lights', artist: 'The Weeknd' },
      { title: 'The Weeknd - Blinding Lights', artist: 'The Weeknd' },
    ])

    expect(buildTrackCandidates('Blinding Lights (Lyric Video)', 'The Weeknd - Topic')).toEqual([
      { title: 'Blinding Lights', artist: 'The Weeknd' },
    ])
  })

  test('buildTrackCandidates falls back to Unknown when no artist is provided', () => {
    expect(buildTrackCandidates('Blinding Lights', '')).toEqual([
      { title: 'Blinding Lights', artist: 'Unknown' },
    ])
  })
})

describe('selectBestRecords', () => {
  const candidate = { title: 'Blinding Lights', artist: 'The Weeknd' }

  test('accepts synced lyrics within the duration tolerance', () => {
    const result = selectBestRecords(
      [record({ duration: 200 + LYRICS.syncDurationToleranceS })],
      candidate,
      200,
    )

    expect(result.synced?.syncedLines).toEqual([{ timeMs: 1000, text: 'Synced lyrics' }])
    expect(result.synced?.plainLyrics).toBe('Plain lyrics')
  })

  test('rejects synced lyrics whose duration is off and keeps plain lyrics', () => {
    const result = selectBestRecords(
      [record({ duration: 230, syncedLyrics: '[00:01.00]Wrong timing' })],
      candidate,
      200,
    )

    expect(result.synced).toBeNull()
    expect(result.plain?.plainLyrics).toBe('Plain lyrics')
  })

  test('uses synced text as plain fallback when timing is off', () => {
    const result = selectBestRecords(
      [record({ duration: 230, plainLyrics: null })],
      candidate,
      200,
    )

    expect(result.synced).toBeNull()
    expect(result.plain?.plainLyrics).toBe('Synced lyrics')
  })

  test('prefers the matching duration among synced records', () => {
    const result = selectBestRecords(
      [
        record({ id: 1, duration: 198, syncedLyrics: '[00:01.00]Close' }),
        record({ id: 2, duration: 201, syncedLyrics: '[00:01.00]Closer' }),
      ],
      candidate,
      200,
    )

    expect(result.synced?.record.id).toBe(2)
  })

  test('rejects unrelated titles or artists', () => {
    const result = selectBestRecords(
      [
        record({ trackName: 'Different Song', artistName: 'The Weeknd' }),
        record({ trackName: 'Blinding Lights', artistName: 'Completely Other' }),
      ],
      candidate,
      200,
    )

    expect(result).toEqual({ synced: null, plain: null, instrumental: null })
  })

  test('handles CJK titles without relying on spacing', () => {
    const result = selectBestRecords(
      [record({ trackName: '夜に駆ける', artistName: 'YOASOBI', duration: 261 })],
      { title: '夜に駆ける', artist: 'YOASOBI' },
      261,
    )

    expect(result.synced).not.toBeNull()
  })

  test('reports instrumental records', () => {
    const result = selectBestRecords(
      [record({ instrumental: true, plainLyrics: null, syncedLyrics: null })],
      candidate,
      200,
    )

    expect(result.instrumental?.id).toBe(1)
    expect(result.synced).toBeNull()
    expect(result.plain).toBeNull()
  })
})

import { describe, expect, test } from 'bun:test'
import { isLatinLyrics, latinLetterRatio } from '../../../../src/features/lyrics/domain/lyrics-text'
import { selectBestRecords } from '../../../../src/features/lyrics/domain/record-selection'
import {
  buildTrackCandidates,
  cleanArtist,
  cleanTitle,
} from '../../../../src/features/lyrics/domain/track-candidates'
import { compareTrack } from '../../../../src/features/lyrics/domain/track-matching'
import { LYRICS } from '@music-in-sync/shared'
import type { LrclibRecord } from '../../../../src/features/lyrics/domain/types'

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

  test('cleanTitle strips long descriptor suffixes from messy Indian-video titles', () => {
    expect(cleanTitle('Deewani Mastani - Official Video Song')).toBe('Deewani Mastani')
    expect(cleanTitle('Humdard Full Video Song')).toBe('Humdard')
    expect(cleanTitle('Hawayein - Lyrical Video')).toBe('Hawayein')
    expect(cleanTitle('Nashe Si Chadh Gayi Song Lyrics')).toBe('Nashe Si Chadh Gayi')
    expect(cleanTitle('Samjhawan - Instagram Version')).toBe('Samjhawan')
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

  test('buildTrackCandidates splits pipe-separated titles', () => {
    expect(
      buildTrackCandidates(
        'Meri Tarah Tum Bhi | Alka Yagnik | Babul Supriyo | Kya Yehi Pyaar Hai (2002)',
        'Bollywood Songs',
      )[0],
    ).toEqual({
      title: 'Meri Tarah Tum Bhi',
      artist: 'Alka Yagnik, Babul Supriyo, Kya Yehi Pyaar Hai',
      artistHints: ['Alka Yagnik', 'Babul Supriyo', 'Kya Yehi Pyaar Hai', 'Bollywood Songs'],
    })
  })

  test('buildTrackCandidates cleans the first pipe segment and keeps segment hints', () => {
    const candidates = buildTrackCandidates(
      'Deewani Mastani - Official Video Song | Deepika Padukone | Shreya Ghosh',
      'Tips Official',
    )
    expect(candidates).toHaveLength(2)
    expect(candidates[0]).toEqual({
      title: 'Deewani Mastani',
      artist: 'Deepika Padukone, Shreya Ghosh',
      artistHints: ['Deepika Padukone', 'Shreya Ghosh', 'Tips Official'],
    })
    // The second candidate is the full-title/channel fallback, not a
    // garbage dash-split of the pipe title.
    expect(candidates[1]).toMatchObject({ artist: 'Tips Official' })
  })

  test('buildTrackCandidates does not dash-split pipe titles into garbage', () => {
    const candidates = buildTrackCandidates(
      'Kesariya - Official Video | Brahmastra | Ranbir Kapoor, Alia Bhatt | Pritam | Arijit Singh',
      'Sony Music India',
    )
    expect(candidates[0]).toMatchObject({ title: 'Kesariya' })
    expect(candidates[1]).toMatchObject({ artist: 'Sony Music India' })
  })

  test('buildTrackCandidates falls back to Unknown when no artist is provided', () => {
    expect(buildTrackCandidates('Blinding Lights', '')).toEqual([
      { title: 'Blinding Lights', artist: 'Unknown' },
    ])
  })
})

describe('compareTrack', () => {
  const candidate = { title: 'Blinding Lights', artist: 'The Weeknd' }

  test('scores an exact title and artist match highest', () => {
    const comparison = compareTrack(
      candidate,
      { title: 'Blinding Lights', artist: 'The Weeknd' },
      200,
      200,
    )
    expect(comparison).toMatchObject({ ok: true, score: 5, durationDelta: 0 })
  })

  test('rejects a mismatched artist', () => {
    const comparison = compareTrack(
      candidate,
      { title: 'Blinding Lights', artist: 'Completely Other' },
      200,
      200,
    )
    expect(comparison.ok).toBe(false)
  })

  test('accepts a pipe-derived candidate against the plain record', () => {
    const [pipeCandidate] = buildTrackCandidates(
      'Meri Tarah Tum Bhi | Alka Yagnik | Babul Supriyo | Kya Yehi Pyaar Hai (2002)',
      'Bollywood Songs',
    )
    const comparison = compareTrack(
      pipeCandidate!,
      { title: 'Meri Tarah Tum Bhi', artist: 'Alka Yagnik, Babul Supriyo' },
      298,
      298,
    )
    expect(comparison.ok).toBe(true)
    expect(comparison.titleSimilarity).toBe(1)
  })

  test('matches a messy pipe title via its singer hint and fuzzy spelling', () => {
    const [deewaniCandidate] = buildTrackCandidates(
      'Deewani Mastani - Official Video Song | Deepika Padukone | Shreya Ghosh',
      'Tips Official',
    )
    const comparison = compareTrack(
      deewaniCandidate!,
      { title: 'Deewani Mastani', artist: 'Shreya Ghoshal' },
      340,
      340,
    )
    expect(comparison.ok).toBe(true)
    expect(comparison.titleSimilarity).toBe(1)
    expect(comparison.artistSimilarity).toBeGreaterThan(0.9)
  })

  test('tolerates misspelled artist tokens', () => {
    const comparison = compareTrack(
      { title: 'Meri Tarah Tum Bhi', artist: 'Babul Suprio' },
      { title: 'Meri Tarah Tum Bhi', artist: 'Babul Supriyo' },
      298,
      298,
    )
    expect(comparison.ok).toBe(true)
  })

  test('boosts a fully contained short title against a messy long one', () => {
    const comparison = compareTrack(
      { title: 'Kabira - Yeh Jawaani Hai Deewani', artist: 'Tochi Raina' },
      { title: 'Kabira', artist: 'Tochi Raina' },
      223,
      223,
    )
    expect(comparison.ok).toBe(true)
    expect(comparison.titleSimilarity).toBeGreaterThanOrEqual(0.85)
  })
})

describe('latin script detection', () => {
  test('classifies roman and Devanagari lyrics', () => {
    expect(latinLetterRatio('Meri tarah tum bhi kabhi pyaar karke dekho na')).toBe(1)
    expect(isLatinLyrics('Meri tarah tum bhi kabhi pyaar karke dekho na')).toBe(true)
    expect(isLatinLyrics('प्यार मोहब्बत ज़िंदगी')).toBe(false)
    expect(isLatinLyrics('')).toBe(false)
    expect(isLatinLyrics(null)).toBe(false)
  })

  test('uses a 50% Latin-letter threshold for mixed text', () => {
    expect(isLatinLyrics('aaaaमेरी')).toBe(true)
    expect(isLatinLyrics('aaमेरीतरह')).toBe(false)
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

  test('prefers Latin-script plain lyrics over a closer non-Latin record', () => {
    const result = selectBestRecords(
      [
        record({ id: 1, duration: 200, syncedLyrics: null, plainLyrics: 'प्यार मोहब्बत ज़िंदगी' }),
        record({ id: 2, duration: 210, syncedLyrics: null, plainLyrics: 'Roman plain lyrics here' }),
      ],
      candidate,
      200,
    )
    expect(result.plain?.record.id).toBe(2)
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

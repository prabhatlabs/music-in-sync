import type { LyricLine } from '@music-in-sync/shared'
import { LYRICS } from '@music-in-sync/shared'
import { parseLrc } from './lrc'
import { isLatinLyrics, normalizePlainLyrics } from './lyrics-text'
import { compareTrack } from './track-matching'
import type { LrclibRecord, TrackCandidate } from './types'

export interface SelectedSynced {
  record: LrclibRecord
  syncedLines: LyricLine[]
  plainLyrics: string | null
}

export interface SelectedPlain {
  record: LrclibRecord
  plainLyrics: string
}

export interface RecordSelection {
  synced: SelectedSynced | null
  plain: SelectedPlain | null
  instrumental: LrclibRecord | null
}

interface Ranked<T> {
  item: T
  rank: number
  durationDelta: number
}

function best<T>(items: Ranked<T>[]): T | null {
  items.sort((a, b) => b.rank - a.rank || a.durationDelta - b.durationDelta)
  return items[0]?.item ?? null
}

/**
 * Pick the best matching LRCLIB record. Synced lyrics are only accepted within
 * the ±2s duration window; plain lyrics can come from any matching record, and
 * a synced record's text is used as a plain fallback when its timing is off.
 */
export function selectBestRecords(
  records: LrclibRecord[],
  candidate: TrackCandidate,
  duration: number,
): RecordSelection {
  const syncedCandidates: Ranked<SelectedSynced>[] = []
  const plainCandidates: Ranked<SelectedPlain>[] = []
  const instrumentalCandidates: Ranked<LrclibRecord>[] = []

  for (const record of records) {
    const comparison = compareTrack(
      candidate,
      { title: record.trackName, artist: record.artistName },
      record.duration,
      duration,
    )
    if (!comparison.ok) continue

    const durationDelta = comparison.durationDelta
    const metadataScore = comparison.score

    if (record.instrumental) {
      instrumentalCandidates.push({
        item: record,
        rank: metadataScore - Math.min(durationDelta, 30) * 0.02,
        durationDelta,
      })
      continue
    }

    const parsedSynced = record.syncedLyrics ? parseLrc(record.syncedLyrics) : []
    const derivedPlain =
      parsedSynced.length > 0 ? parsedSynced.map((line) => line.text).join('\n') : null
    const plainLyrics = normalizePlainLyrics(record.plainLyrics) ?? derivedPlain

    if (parsedSynced.length > 0 && durationDelta <= LYRICS.syncDurationToleranceS) {
      syncedCandidates.push({
        item: { record, syncedLines: parsedSynced, plainLyrics },
        rank: metadataScore - durationDelta * 0.2,
        durationDelta,
      })
    }

    if (plainLyrics) {
      plainCandidates.push({
        item: { record, plainLyrics },
        // Prefer Latin-script plain lyrics among otherwise similar records;
        // synced selection above is unaffected (script-blind).
        rank:
          metadataScore -
          Math.min(durationDelta, 30) * 0.03 +
          (isLatinLyrics(plainLyrics) ? 1 : 0),
        durationDelta,
      })
    }
  }

  return {
    synced: best(syncedCandidates),
    plain: best(plainCandidates),
    instrumental: best(instrumentalCandidates),
  }
}

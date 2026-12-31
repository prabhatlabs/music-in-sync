import type { LyricLine } from '@music-in-sync/shared'
import { parseLrc } from './lrc'
import type { LrclibRecord, TrackCandidate } from './types'

/** LRCLIB's own signature lookup uses a ±2 second duration window. */
export const SYNC_DURATION_TOLERANCE_S = 2

const VERSION_WORDS =
  /\b(?:live|remix|remixed|mix|acoustic|unplugged|instrumental|karaoke|cover|demo|edit|version|session|mono|stereo|sped\s*up|slowed|nightcore|8d|orchestral|piano)\b/i
const NOISE_WORDS =
  /\b(?:official|lyric|lyrics|visuali[sz]er|music\s+video|audio|video|hd|hq|4k|1080p|explicit|clean|remaster(?:ed)?|colou?r\s+coded|closed\s+captions?)\b/i
const FEAT_WORDS = /\b(?:feat|ft|featuring)\b/i
const NOISE_PHRASE =
  '(?:official\\s+(?:music\\s+|lyric\\s+)?(?:video|audio)|lyric\\s+video|lyrics?|visuali[sz]er|music\\s+video|audio|hd|hq|4k|1080p|remaster(?:ed)?(?:\\s+\\d{4})?)'
const TRAILING_NOISE = new RegExp(`(?:\\s*[-–—|]\\s*|\\s+)${NOISE_PHRASE}\\s*$`, 'i')
const ARTIST_TITLE_SEPARATOR = /^(.{1,120}?)\s+[-–—]\s+(.+)$/
const CJK_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function trimSeparators(value: string): string {
  return value.replace(/^[\s\-–—|]+|[\s\-–—|]+$/g, '').trim()
}

/** Remove YouTube-style decorations while keeping meaningful versions. */
export function cleanTitle(value: string): string {
  const original = collapseWhitespace(decodeEntities(value))
  if (!original) return ''

  let title = original.replace(/\s*[([{]([^)\]}]*)[)\]}]/g, (_match, inner: string) => {
    const content = collapseWhitespace(inner)
    if (!content) return ''
    if (FEAT_WORDS.test(content) || /^\s*from\b/i.test(content)) return ''
    if (NOISE_WORDS.test(content) && !VERSION_WORDS.test(content)) return ''
    return ` (${content})`
  })

  title = collapseWhitespace(title)
  for (let i = 0; i < 3; i++) {
    const next = trimSeparators(title.replace(TRAILING_NOISE, ''))
    if (next === title) break
    title = next
  }

  title = trimSeparators(title)
  return title || original
}

/** Strip channel suffixes such as " - Topic" and "VEVO" from an artist name. */
export function cleanArtist(value: string): string {
  let artist = collapseWhitespace(decodeEntities(value))
  if (!artist) return ''

  artist = artist.replace(/\s*[-–—]\s*topic\s*$/i, '').trim()

  if (/vevo$/i.test(artist)) {
    const base = artist.slice(0, -4).trim()
    const spaced = base
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    artist = spaced || base
  }

  return trimSeparators(collapseWhitespace(artist))
}

function addCandidate(
  candidates: TrackCandidate[],
  title: string,
  artist: string,
): void {
  const cleanedTitle = trimSeparators(collapseWhitespace(title))
  const cleanedArtist = trimSeparators(collapseWhitespace(artist))
  if (!cleanedTitle || !cleanedArtist) return

  const key = `${cleanedTitle.toLowerCase()}\u0000${cleanedArtist.toLowerCase()}`
  if (candidates.some((item) => `${item.title.toLowerCase()}\u0000${item.artist.toLowerCase()}` === key)) {
    return
  }
  candidates.push({ title: cleanedTitle, artist: cleanedArtist })
}

/**
 * Build a small, deduplicated set of title/artist candidates. YouTube titles
 * are commonly "Artist - Song (Official Video)"; split those first, then keep
 * a channel-based candidate as a fallback for titles whose dash is not a
 * separator.
 */
export function buildTrackCandidates(title: string, artist: string): TrackCandidate[] {
  const channelArtist = cleanArtist(artist)
  const fullTitle = cleanTitle(title)
  const candidates: TrackCandidate[] = []

  const split = ARTIST_TITLE_SEPARATOR.exec(fullTitle)
  if (split) {
    const left = cleanArtist(split[1] ?? '')
    const right = cleanTitle(split[2] ?? '')
    if (left && right) addCandidate(candidates, right, left)
  }

  if (fullTitle) addCandidate(candidates, fullTitle, channelArtist)

  if (candidates.length === 0) {
    addCandidate(
      candidates,
      collapseWhitespace(title) || title.trim(),
      channelArtist || collapseWhitespace(artist) || 'Unknown',
    )
  }

  return candidates.slice(0, 2)
}

function searchTokens(value: string): string[] {
  return (
    value
      .normalize('NFKD')
      .replace(/\p{M}+/gu, '')
      .toLowerCase()
      .replace(/&/g, ' and ')
      .match(/[\p{L}\p{N}]+/gu) ?? []
  )
}

function multisetSimilarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0
  const counts = new Map<string, number>()
  for (const token of a) counts.set(token, (counts.get(token) ?? 0) + 1)

  let common = 0
  for (const token of b) {
    const remaining = counts.get(token) ?? 0
    if (remaining > 0) {
      common++
      counts.set(token, remaining - 1)
    }
  }
  return (2 * common) / (a.length + b.length)
}

function compareTitles(
  queryTitle: string,
  recordTitle: string,
): { ok: boolean; similarity: number } {
  const queryTokens = searchTokens(cleanTitle(queryTitle))
  const recordTokens = searchTokens(cleanTitle(recordTitle))
  const similarity = multisetSimilarity(queryTokens, recordTokens)

  const queryCompact = queryTokens.join('')
  const recordCompact = recordTokens.join('')
  const compactMatch =
    queryCompact.length >= 2 &&
    recordCompact.length >= 2 &&
    (CJK_SCRIPT.test(queryCompact) || CJK_SCRIPT.test(recordCompact)) &&
    (queryCompact.includes(recordCompact) || recordCompact.includes(queryCompact))

  return {
    ok: similarity >= 0.6 || compactMatch,
    similarity: compactMatch ? Math.max(similarity, 0.8) : similarity,
  }
}

export function normalizePlainLyrics(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null
  const text = value.replace(/\r\n?/g, '\n').trim()
  return text.length > 0 ? text : null
}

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
    const title = compareTitles(candidate.title, record.trackName)
    if (!title.ok) continue

    const artistSimilarity = multisetSimilarity(
      searchTokens(cleanArtist(candidate.artist)),
      searchTokens(cleanArtist(record.artistName)),
    )
    const artistOk =
      artistSimilarity >= 0.34 || (title.similarity >= 0.9 && artistSimilarity > 0)
    if (!artistOk) continue

    const durationDelta = Math.abs(record.duration - duration)
    const metadataScore = title.similarity * 3 + artistSimilarity * 2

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

    if (parsedSynced.length > 0 && durationDelta <= SYNC_DURATION_TOLERANCE_S) {
      syncedCandidates.push({
        item: { record, syncedLines: parsedSynced, plainLyrics },
        rank: metadataScore - durationDelta * 0.2,
        durationDelta,
      })
    }

    if (plainLyrics) {
      plainCandidates.push({
        item: { record, plainLyrics },
        rank: metadataScore - Math.min(durationDelta, 30) * 0.03,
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

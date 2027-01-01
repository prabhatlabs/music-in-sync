import type { LyricLine } from '@music-in-sync/shared'
import { LYRICS } from '@music-in-sync/shared'
import { parseLrc } from './lrc'
import type { LrclibRecord, TrackCandidate } from './types'

const VERSION_WORDS =
  /\b(?:live|remix|remixed|mix|acoustic|unplugged|instrumental|karaoke|cover|demo|edit|version|session|mono|stereo|sped\s*up|slowed|nightcore|8d|orchestral|piano)\b/i
const NOISE_WORDS =
  /\b(?:official|lyric|lyrics|visuali[sz]er|music\s+video|audio|video|hd|hq|4k|1080p|explicit|clean|remaster(?:ed)?|colou?r\s+coded|closed\s+captions?)\b/i
const FEAT_WORDS = /\b(?:feat|ft|featuring)\b/i
const NOISE_PHRASE =
  '(?:official\\s+(?:music\\s+|lyric\\s+)?(?:video|audio)(?:\\s+song)?|full\\s+(?:video|audio)?\\s*song|complete\\s+song|lyrical\\s+video(?:\\s+song)?|lyric\\s+video(?:\\s+song)?|(?:video|audio)\\s+song|song\\s+lyrics|lyrics?\\s+song|lyrics?|visuali[sz]er|music\\s+video|audio|hd(?:\\s+video(?:\\s+song)?)?|hq|4k|8k|1080p|instagram\\s+version|remaster(?:ed)?(?:\\s+\\d{4})?)'
const TRAILING_NOISE = new RegExp(`(?:\\s*[-–—|]\\s*|\\s+)${NOISE_PHRASE}\\s*$`, 'i')
const DESCRIPTOR_START =
  /^(?:official|lyrical|lyric|full|complete|video|audio|music|song|hd|hq|4k|8k|instagram)\b/i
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
  for (let i = 0; i < 4; i++) {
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
  artistHints?: string[],
): void {
  const cleanedTitle = trimSeparators(collapseWhitespace(title))
  const cleanedArtist = trimSeparators(collapseWhitespace(artist))
  if (!cleanedTitle || !cleanedArtist) return

  const key = `${cleanedTitle.toLowerCase()}\u0000${cleanedArtist.toLowerCase()}`
  if (candidates.some((item) => `${item.title.toLowerCase()}\u0000${item.artist.toLowerCase()}` === key)) {
    return
  }
  const hints = [...new Set((artistHints ?? []).map((hint) => collapseWhitespace(hint)).filter(Boolean))]
  candidates.push({
    title: cleanedTitle,
    artist: cleanedArtist,
    ...(hints.length > 0 ? { artistHints: hints } : {}),
  })
}

function cleanArtistHint(segment: string): string {
  const hint = cleanArtist(cleanTitle(segment).replace(/\s*\(\d{4}\)\s*$/, ''))
  if (!hint || !/[\p{L}\p{N}]/u.test(hint)) return ''
  if (/^(?:4k|8k|hd|hq|1080p)$/i.test(hint)) return ''
  return hint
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

  // Pipe-separated YouTube titles such as
  // "Song - Official Video Song | Actor | Singer": the first segment holds
  // the track title, and every remaining segment is kept as its own artist
  // hint (segments may be the movie, actors, composer, or singers).
  const pipeSegments = fullTitle
    .split('|')
    .map((segment) => collapseWhitespace(segment))
    .filter(Boolean)
  const hasPipes = pipeSegments.length >= 2
  if (hasPipes) {
    const firstSegment = pipeSegments[0] ?? ''
    const pipeTitle = cleanTitle(firstSegment)
    const segmentHints = pipeSegments
      .slice(1)
      .map(cleanArtistHint)
      .filter(Boolean)
    // "Artist - Song | …" puts the artist before the dash in segment one.
    const firstDash = ARTIST_TITLE_SEPARATOR.exec(cleanTitle(firstSegment))
    const dashLeftHint = firstDash ? cleanArtistHint(firstDash[1] ?? '') : ''
    if (dashLeftHint && dashLeftHint !== pipeTitle && !segmentHints.includes(dashLeftHint)) {
      segmentHints.unshift(dashLeftHint)
    }
    const artistHints = [...segmentHints]
    if (channelArtist && !artistHints.includes(channelArtist)) artistHints.push(channelArtist)
    const pipeArtist = segmentHints.join(', ') || channelArtist
    if (pipeTitle && pipeArtist) addCandidate(candidates, pipeTitle, pipeArtist, artistHints)
  }

  // Dash-splitting a pipe title only produces garbage candidates (the dash
  // usually precedes a descriptor, movie, or actor), so it applies solely
  // to pipe-free "Artist - Song" titles with a non-descriptor right side.
  const split = hasPipes ? null : ARTIST_TITLE_SEPARATOR.exec(fullTitle)
  if (split) {
    const left = cleanArtist(split[1] ?? '')
    const right = cleanTitle(split[2] ?? '')
    if (left && right && !DESCRIPTOR_START.test(right)) {
      addCandidate(candidates, right, left)
    }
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

/**
 * Canonical key form of a title/artist for persistent-store lookups: the
 * same cleaning + tokenization the matcher uses, joined deterministically.
 * Falls back to collapsed lowercase text when no letters/digits remain.
 * Used for both stored keys and read probes so they always agree.
 */
export function normalizeTitleKey(value: string): string {
  return searchTokens(cleanTitle(value)).join(' ') || collapseWhitespace(value).toLowerCase()
}

export function normalizeArtistKey(value: string): string {
  return searchTokens(cleanArtist(value)).join(' ') || collapseWhitespace(value).toLowerCase()
}

function editDistance(a: string, b: string): number {
  let previous: number[] = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const current: number[] = [i]
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      current.push(
        Math.min(
          (previous[j] ?? 0) + 1,
          (current[j - 1] ?? 0) + 1,
          (previous[j - 1] ?? 0) + cost,
        ),
      )
    }
    previous = current
  }
  return previous[b.length] ?? 0
}

/**
 * Tolerate common YouTube-title misspellings/truncations when comparing
 * tokens: exact matches, prefix matches (`ghosh`/`ghoshal`), and small
 * edit distances (`suprio`/`supriyo`).
 */
function tokensFuzzyEqual(a: string, b: string): boolean {
  if (a === b) return true
  const minLength = Math.min(a.length, b.length)
  if (minLength >= 4 && (a.startsWith(b) || b.startsWith(a))) return true
  if (Math.abs(a.length - b.length) > 2) return false
  const distance = editDistance(a, b)
  return (distance <= 1 && minLength >= 5) || (distance <= 2 && minLength >= 8)
}

function multisetCommon(a: string[], b: string[]): number {
  const usedB = new Array<boolean>(b.length).fill(false)
  const usedA = new Array<boolean>(a.length).fill(false)
  let common = 0

  for (let i = 0; i < a.length; i++) {
    const token = a[i]
    if (token === undefined) continue
    for (let j = 0; j < b.length; j++) {
      if (!usedB[j] && b[j] === token) {
        usedB[j] = true
        usedA[i] = true
        common++
        break
      }
    }
  }
  for (let i = 0; i < a.length; i++) {
    if (usedA[i]) continue
    const token = a[i]
    if (token === undefined) continue
    for (let j = 0; j < b.length; j++) {
      const other = b[j]
      if (!usedB[j] && other !== undefined && tokensFuzzyEqual(token, other)) {
        usedB[j] = true
        usedA[i] = true
        common++
        break
      }
    }
  }
  return common
}

function multisetSimilarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0
  return (2 * multisetCommon(a, b)) / (a.length + b.length)
}

function compareTitles(
  queryTitle: string,
  recordTitle: string,
): { ok: boolean; similarity: number } {
  const queryTokens = searchTokens(cleanTitle(queryTitle))
  const recordTokens = searchTokens(cleanTitle(recordTitle))
  let similarity = multisetSimilarity(queryTokens, recordTokens)

  // A short record title fully contained in a longer messy candidate title
  // (movie/actor/descriptor tails) should not be diluted by Dice scoring.
  const minLength = Math.min(queryTokens.length, recordTokens.length)
  if (minLength > 0 && multisetCommon(queryTokens, recordTokens) === minLength) {
    similarity = Math.max(similarity, 0.85)
  }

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

export interface TrackComparison {
  ok: boolean
  titleSimilarity: number
  artistSimilarity: number
  /** Title/artist match quality, before any duration penalty. */
  score: number
  durationDelta: number
}

/**
 * Shared accept/score logic for matching a track candidate against a
 * provider record: the title must be similar enough and the artist must
 * corroborate it (a near-perfect title needs only a weak artist signal).
 */
function artistSimilarityFor(candidate: TrackCandidate, recordArtist: string): number {
  const recordTokens = searchTokens(cleanArtist(recordArtist))
  if (recordTokens.length === 0) return 0

  // Score against the primary artist and every hint, keeping the best:
  // actor/movie hints score low on their own instead of diluting the
  // singer hint when all segments are joined into one string.
  const hintStrings = [candidate.artist, ...(candidate.artistHints ?? [])]
  let best = 0
  for (const hint of hintStrings) {
    if (!hint) continue
    const similarity = multisetSimilarity(searchTokens(cleanArtist(hint)), recordTokens)
    if (similarity > best) best = similarity
  }
  return best
}

export function compareTrack(
  candidate: TrackCandidate,
  record: { title: string; artist: string },
  recordDuration: number,
  targetDuration: number,
): TrackComparison {
  const title = compareTitles(candidate.title, record.title)
  const artistSimilarity = artistSimilarityFor(candidate, record.artist)
  const artistOk =
    artistSimilarity >= 0.34 || (title.similarity >= 0.9 && artistSimilarity > 0)

  return {
    ok: title.ok && artistOk,
    titleSimilarity: title.similarity,
    artistSimilarity,
    score: title.similarity * 3 + artistSimilarity * 2,
    durationDelta: Math.abs(recordDuration - targetDuration),
  }
}

export function normalizePlainLyrics(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null
  const text = value.replace(/\r\n?/g, '\n').trim()
  return text.length > 0 ? text : null
}

/** Share of letters in `text` written in the Latin script (0–1). */
export function latinLetterRatio(text: string): number {
  const letters = text.match(/\p{L}/gu) ?? []
  if (letters.length === 0) return 0
  const latin = text.match(/\p{Script=Latin}/gu) ?? []
  return Math.min(1, latin.length / letters.length)
}

/** Whether most letters in the lyrics use English/Latin characters. */
export function isLatinLyrics(text: string | null | undefined): boolean {
  return !!text && latinLetterRatio(text) >= 0.5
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

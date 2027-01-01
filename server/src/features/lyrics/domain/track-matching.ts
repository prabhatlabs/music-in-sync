import { cleanArtist, cleanTitle, collapseWhitespace } from './track-candidates'
import type { TrackCandidate } from './types'

const CJK_SCRIPT = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u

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

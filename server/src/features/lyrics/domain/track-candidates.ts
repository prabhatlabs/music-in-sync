import type { TrackCandidate } from './types'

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

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
}

export function collapseWhitespace(value: string): string {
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

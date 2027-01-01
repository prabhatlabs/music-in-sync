import { normalizePlainLyrics } from '../domain/lyrics-text'
import { compareTrack } from '../domain/track-matching'
import type { TrackCandidate } from '../domain/types'

export interface JioSaavnHit {
  id: string
  title: string
  artistName: string
  duration: number
  hasLyrics: boolean
  permaUrl: string
}

function getObject(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function getString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function parseDuration(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return Math.round(value)
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value)
    return parsed > 0 ? parsed : 0
  }
  return 0
}

function parseHasLyrics(value: unknown): boolean {
  return value === true || value === 1 || value === 'true' || value === '1'
}

function hitArtistName(moreInfo: Record<string, unknown>): string {
  const artistMap = getObject(moreInfo.artistMap)
  const primaryArtists = artistMap?.primary_artists
  if (Array.isArray(primaryArtists)) {
    const names = primaryArtists
      .map((artist) => getString(getObject(artist)?.name))
      .filter((name): name is string => name !== null)
    if (names.length > 0) return names.join(', ')
  }
  return getString(moreInfo.music) ?? ''
}

/** Parse a `search.getResults` payload into normalized hits. */
export function parseJioSaavnSearchResults(data: unknown): JioSaavnHit[] {
  const results = getObject(data)?.results
  if (!Array.isArray(results)) return []

  const hits: JioSaavnHit[] = []
  for (const raw of results) {
    const record = getObject(raw)
    const id = getString(record?.id)
    const title = getString(record?.title)
    const permaUrl = getString(record?.perma_url)
    if (!record || !id || !title || !permaUrl) continue

    const moreInfo = getObject(record.more_info) ?? {}
    hits.push({
      id,
      title,
      artistName: hitArtistName(moreInfo),
      duration: parseDuration(moreInfo.duration),
      hasLyrics: parseHasLyrics(moreInfo.has_lyrics),
      permaUrl,
    })
  }
  return hits
}

/**
 * Rank lyric-bearing hits against a candidate with the shared matching
 * thresholds. Duration is only a tie-break penalty (JioSaavn lyrics are
 * plain text, so there is no sync tolerance to gate on).
 */
export function selectJioSaavnHits(
  hits: JioSaavnHit[],
  candidate: TrackCandidate,
  duration: number,
): JioSaavnHit[] {
  return hits
    .filter((hit) => hit.hasLyrics)
    .map((hit) => {
      const comparison = compareTrack(
        candidate,
        { title: hit.title, artist: hit.artistName },
        hit.duration,
        duration,
      )
      return {
        hit,
        comparison,
        rank: comparison.score - Math.min(comparison.durationDelta, 30) * 0.03,
      }
    })
    .filter((entry) => entry.comparison.ok)
    .sort(
      (a, b) => b.rank - a.rank || a.comparison.durationDelta - b.comparison.durationDelta,
    )
    .map((entry) => entry.hit)
}

/**
 * Derive the lyrics page URL from a song perma-url:
 * `/song/<slug>/<token>` → `/lyrics/<slug>-lyrics/<token>`. The token (not
 * the search result `id`) is the authoritative path segment.
 */
export function jioSaavnLyricsUrl(permaUrl: string): string | null {
  let url: URL
  try {
    url = new URL(permaUrl)
  } catch {
    return null
  }
  const segments = url.pathname.split('/').filter(Boolean)
  const songIndex = segments.indexOf('song')
  const slug = songIndex >= 0 ? segments[songIndex + 1] : undefined
  const token = songIndex >= 0 ? segments[songIndex + 2] : undefined
  if (!slug || !token) return null

  url.pathname = `/lyrics/${slug}-lyrics/${token}`
  url.search = ''
  url.hash = ''
  return url.toString()
}

function normalizeJioSaavnLyrics(value: string): string | null {
  const text = normalizePlainLyrics(value.replace(/\n{3,}/g, '\n\n'))
  return text ? text.replace(/[ \t]+\n/g, '\n') : null
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
}

/**
 * Extract plain lyrics from a server-rendered JioSaavn page. The full text
 * is baked into the HTML twice: as `lyrics.content` inside the
 * `window.__INITIAL_DATA__` blob, and as rendered lines in `div.lyrics`.
 */
export function extractJioSaavnLyrics(html: string): string | null {
  const contentMatch = /"lyrics":\{"content":"((?:\\.|[^"\\])*)"/.exec(html)
  const encodedContent = contentMatch?.[1]
  if (encodedContent !== undefined) {
    try {
      const parsed = JSON.parse(`"${encodedContent}"`) as unknown
      if (typeof parsed === 'string') {
        const text = normalizeJioSaavnLyrics(parsed)
        if (text) return text
      }
    } catch {
      // Fall through to the rendered markup below.
    }
  }

  const renderedMatch =
    /<div class="lyrics banner">[\s\S]*?Lyrics<\/h2>([\s\S]*?)<p><strong>Lyrics powered by/.exec(
      html,
    )
  const renderedFragment = renderedMatch?.[1]
  if (renderedFragment !== undefined) {
    const text = decodeHtmlEntities(
      renderedFragment.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''),
    )
    return normalizeJioSaavnLyrics(text)
  }

  return null
}

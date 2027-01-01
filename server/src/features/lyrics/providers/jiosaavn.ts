import { APP, LYRICS } from '@music-in-sync/shared'
import { LyricsUpstreamError } from '../domain/errors'
import {
  extractJioSaavnLyrics,
  jioSaavnLyricsUrl,
  parseJioSaavnSearchResults,
  selectJioSaavnHits,
  type JioSaavnHit,
} from './jiosaavn-parser'
import type { TrackCandidate } from '../domain/types'

const DEFAULT_BASE_URL = 'https://www.jiosaavn.com'
const SEARCH_RESULTS = 20
const MAX_LYRICS_FETCHES = 2

export interface JioSaavnLyricsResult {
  trackName: string
  artistName: string
  plainLyrics: string
  /** Hit duration in seconds (0 when the search payload omitted it). */
  duration?: number
}

export interface JioSaavnClientOptions {
  fetch?: typeof fetch
  baseUrl?: string
  userAgent?: string
  timeoutMs?: number
  now?: () => number
}

/**
 * Best-effort JioSaavn fallback. Search returns candidates with only a
 * lyric snippet, so the winner's lyrics page is fetched and the plain text
 * extracted from its embedded data. Failures are soft at the service layer.
 */
export class JioSaavnClient {
  private readonly fetchFn: typeof fetch
  private readonly baseUrl: string
  private readonly userAgent: string
  private readonly timeoutMs: number
  private readonly now: () => number

  constructor(options: JioSaavnClientOptions = {}) {
    this.fetchFn = options.fetch ?? fetch
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '')
    this.userAgent = options.userAgent ?? APP.defaultUserAgent
    this.timeoutMs = options.timeoutMs ?? LYRICS.jioSaavnTimeoutMs
    this.now = options.now ?? Date.now
  }

  async getLyrics(
    candidate: TrackCandidate,
    duration: number,
  ): Promise<JioSaavnLyricsResult | null> {
    const deadline = this.now() + this.timeoutMs
    // Search with the primary artist guess first; if nothing acceptable
    // matches (the guess may be an actor/movie segment from a messy
    // YouTube title), retry with the clean title alone. Matching always
    // uses the full candidate, including its artist hints.
    const queries = [`${candidate.title} ${candidate.artist}`.trim()]
    const titleOnly = candidate.title.trim()
    if (candidate.artist.trim() && titleOnly && titleOnly !== queries[0]) {
      queries.push(titleOnly)
    }

    const attemptedUrls = new Set<string>()
    for (const query of queries) {
      const hits = await this.searchByQuery(query, deadline)
      const ranked = selectJioSaavnHits(hits, candidate, duration)

      for (const hit of ranked.slice(0, MAX_LYRICS_FETCHES)) {
        const lyricsUrl = jioSaavnLyricsUrl(hit.permaUrl)
        if (!lyricsUrl || attemptedUrls.has(lyricsUrl)) continue
        attemptedUrls.add(lyricsUrl)
        const html = await this.fetchText(lyricsUrl, deadline)
        if (!html) continue
        const plainLyrics = extractJioSaavnLyrics(html)
        if (plainLyrics) {
          return { trackName: hit.title, artistName: hit.artistName, plainLyrics, duration: hit.duration }
        }
      }
    }
    return null
  }

  private async searchByQuery(query: string, deadline: number): Promise<JioSaavnHit[]> {
    const url = new URL('/api.php', this.baseUrl)
    url.searchParams.set('p', '1')
    url.searchParams.set('q', query)
    url.searchParams.set('_format', 'json')
    url.searchParams.set('_marker', '0')
    url.searchParams.set('api_version', '4')
    url.searchParams.set('ctx', 'web6dot0')
    url.searchParams.set('n', String(SEARCH_RESULTS))
    url.searchParams.set('__call', 'search.getResults')

    const data = await this.requestJson(url, deadline)
    return data === null ? [] : parseJioSaavnSearchResults(data)
  }

  private headers(accept: string): Record<string, string> {
    return {
      Accept: accept,
      'User-Agent': this.userAgent,
      Referer: `${this.baseUrl}/`,
    }
  }

  private remaining(deadline: number): number {
    const remaining = deadline - this.now()
    if (remaining <= 0) {
      throw new LyricsUpstreamError('JioSaavn request timed out.')
    }
    return remaining
  }

  private async requestJson(url: URL, deadline: number): Promise<unknown | null> {
    let res: Response
    try {
      res = await this.fetchFn(url, {
        headers: this.headers('application/json'),
        signal: AbortSignal.timeout(this.remaining(deadline)),
      })
    } catch {
      throw new LyricsUpstreamError('Could not reach JioSaavn.')
    }

    if (res.status === 404) return null
    if (!res.ok) {
      throw new LyricsUpstreamError(`JioSaavn returned HTTP ${res.status}.`, {
        status: res.status,
      })
    }

    const contentType = res.headers.get('content-type')?.toLowerCase() ?? ''
    if (!contentType.includes('json') && !contentType.includes('text/html')) {
      throw new LyricsUpstreamError('JioSaavn returned an unexpected response.')
    }

    try {
      return await res.json()
    } catch {
      throw new LyricsUpstreamError('JioSaavn returned invalid JSON.')
    }
  }

  private async fetchText(url: string, deadline: number): Promise<string | null> {
    let res: Response
    try {
      res = await this.fetchFn(url, {
        headers: this.headers('text/html'),
        signal: AbortSignal.timeout(this.remaining(deadline)),
      })
    } catch {
      throw new LyricsUpstreamError('Could not reach JioSaavn.')
    }

    if (res.status === 404) return null
    if (!res.ok) {
      throw new LyricsUpstreamError(`JioSaavn returned HTTP ${res.status}.`, {
        status: res.status,
      })
    }

    try {
      return await res.text()
    } catch {
      throw new LyricsUpstreamError('JioSaavn returned an unreadable page.')
    }
  }
}

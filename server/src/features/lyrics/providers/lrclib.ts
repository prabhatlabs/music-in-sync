import { APP, LYRICS } from '@music-in-sync/shared'
import { LyricsUpstreamError } from '../domain/errors'
import type { LrclibRecord, TrackCandidate } from '../domain/types'

const DEFAULT_BASE_URL = 'https://lrclib.net/'

export function getLrclibUserAgent(): string {
  return process.env.LRCLIB_USER_AGENT?.trim() || APP.defaultUserAgent
}

export function parseRetryAfter(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined
  const trimmed = value.trim()
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed)
    return Number.isFinite(seconds) ? Math.max(1, Math.ceil(seconds)) : undefined
  }
  const date = Date.parse(trimmed)
  if (Number.isFinite(date)) return Math.max(1, Math.ceil((date - now) / 1000))
  return undefined
}

function parseRecord(value: unknown): LrclibRecord | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>

  const id = typeof raw.id === 'number' && Number.isFinite(raw.id) ? raw.id : null
  const trackName =
    typeof raw.trackName === 'string'
      ? raw.trackName
      : typeof raw.name === 'string'
        ? raw.name
        : null
  const artistName = typeof raw.artistName === 'string' ? raw.artistName : null
  const duration =
    typeof raw.duration === 'number' && Number.isFinite(raw.duration) && raw.duration > 0
      ? Math.round(raw.duration)
      : null

  if (id === null || !trackName || !artistName || duration === null) return null

  return {
    id,
    trackName,
    artistName,
    albumName: typeof raw.albumName === 'string' ? raw.albumName : '',
    duration,
    instrumental: raw.instrumental === true,
    plainLyrics: typeof raw.plainLyrics === 'string' ? raw.plainLyrics : null,
    syncedLyrics: typeof raw.syncedLyrics === 'string' ? raw.syncedLyrics : null,
  }
}

export interface LrclibClientOptions {
  fetch?: typeof fetch
  userAgent?: string
  baseUrl?: string
  timeoutMs?: number
  now?: () => number
}

export class LrclibClient {
  private readonly fetchFn: typeof fetch
  private readonly userAgent: string
  private readonly baseUrl: string
  private readonly timeoutMs: number
  private readonly now: () => number

  constructor(options: LrclibClientOptions = {}) {
    this.fetchFn = options.fetch ?? fetch
    this.userAgent = options.userAgent ?? getLrclibUserAgent()
    this.baseUrl = options.baseUrl ?? DEFAULT_BASE_URL
    this.timeoutMs = options.timeoutMs ?? LYRICS.lrclibTimeoutMs
    this.now = options.now ?? Date.now
  }

  async search(params: TrackCandidate): Promise<LrclibRecord[]> {
    const records = await this.searchOnce(params.title, params.artist)
    // A primary artist guess taken from a messy YouTube title (e.g. an
    // actor segment) can filter out every record; retry title-only and
    // let the caller's matching (which sees all artist hints) filter.
    if (records.length > 0 || !params.artist.trim()) return records
    return this.searchOnce(params.title, '')
  }

  private async searchOnce(title: string, artist: string): Promise<LrclibRecord[]> {
    const url = new URL('/api/search', this.baseUrl)
    url.searchParams.set('track_name', title)
    url.searchParams.set('artist_name', artist)

    const data = await this.request(url)
    if (data === null) return []
    if (!Array.isArray(data)) {
      throw new LyricsUpstreamError('LRCLIB returned an unexpected search response.')
    }

    return data
      .map((item) => parseRecord(item))
      .filter((item): item is LrclibRecord => item !== null)
  }

  async get(params: TrackCandidate & { duration: number }): Promise<LrclibRecord | null> {
    const url = new URL('/api/get', this.baseUrl)
    url.searchParams.set('track_name', params.title)
    url.searchParams.set('artist_name', params.artist)
    url.searchParams.set('duration', String(params.duration))

    const data = await this.request(url)
    if (data === null) return null
    return parseRecord(data)
  }

  private async request(url: URL): Promise<unknown | null> {
    let res: Response
    try {
      res = await this.fetchFn(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': this.userAgent,
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      })
    } catch {
      throw new LyricsUpstreamError('Could not reach LRCLIB.')
    }

    if (res.status === 404) return null

    if (res.status === 429 || res.status === 503) {
      const retryAfterSeconds =
        parseRetryAfter(res.headers.get('retry-after'), this.now()) ?? (res.status === 429 ? 5 : 1)
      throw new LyricsUpstreamError('LRCLIB is temporarily unavailable.', {
        status: res.status,
        retryAfterSeconds,
      })
    }

    if (!res.ok) {
      throw new LyricsUpstreamError(`LRCLIB returned HTTP ${res.status}.`, {
        status: res.status,
      })
    }

    const contentType = res.headers.get('content-type')?.toLowerCase() ?? ''
    if (!contentType.includes('application/json')) {
      throw new LyricsUpstreamError('LRCLIB returned an unexpected response.')
    }

    try {
      return await res.json()
    } catch {
      throw new LyricsUpstreamError('LRCLIB returned invalid JSON.')
    }
  }
}

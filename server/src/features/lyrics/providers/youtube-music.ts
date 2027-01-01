import { LYRICS } from '@music-in-sync/shared'
import { LyricsUpstreamError } from '../domain/errors'
import {
  extractLyricsBrowseId,
  parsePlainLyricsBrowse,
  parseTimedLyricsBrowse,
  type YouTubeLyricsResult,
} from './youtube-music-parser'

const DEFAULT_BASE_URL = 'https://music.youtube.com'
const ANDROID_MUSIC_VERSION = '7.21.50'
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:88.0) Gecko/20100101 Firefox/88.0'

export interface YouTubeLyricsClientOptions {
  fetch?: typeof fetch
  baseUrl?: string
  timeoutMs?: number
  now?: () => number
}

/**
 * Best-effort YouTube Music fallback. YouTube's lyrics endpoint is
 * unauthenticated Innertube: `next` discovers the lyrics browse ID, and
 * `browse` returns either timed lines (mobile client) or plain text (web
 * client). Timed lines are optional and depend on the track.
 */
export class YouTubeLyricsClient {
  private readonly fetchFn: typeof fetch
  private readonly baseUrl: string
  private readonly timeoutMs: number
  private readonly now: () => number

  constructor(options: YouTubeLyricsClientOptions = {}) {
    this.fetchFn = options.fetch ?? fetch
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '')
    this.timeoutMs = options.timeoutMs ?? LYRICS.youtubeTimeoutMs
    this.now = options.now ?? Date.now
  }

  async getLyrics(videoId: string): Promise<YouTubeLyricsResult | null> {
    const deadline = this.now() + this.timeoutMs
    const webVersion = this.webClientVersion()
    const nextData = await this.post(
      'next',
      { videoId, ...this.context('WEB_REMIX', webVersion) },
      deadline,
    )
    const browseId = extractLyricsBrowseId(nextData)
    if (!browseId) return null

    let mobileResult: YouTubeLyricsResult | null = null
    let mobileError: unknown = null
    try {
      const mobileData = await this.post(
        'browse',
        { browseId, ...this.context('ANDROID_MUSIC', ANDROID_MUSIC_VERSION) },
        deadline,
      )
      mobileResult = parseTimedLyricsBrowse(mobileData)
      if (mobileResult?.syncedLines) return mobileResult
    } catch (error) {
      mobileError = error
    }

    // The mobile client is the reliable source for timed cues. Plain lyrics
    // come from the web client; if that fails, keep mobile's plain lines.
    try {
      const webData = await this.post(
        'browse',
        { browseId, ...this.context('WEB_REMIX', webVersion) },
        deadline,
      )
      const plainLyrics = parsePlainLyricsBrowse(webData)
      if (plainLyrics) return { syncedLines: null, plainLyrics }
    } catch (error) {
      if (mobileResult?.plainLyrics) return mobileResult
      if (mobileError) throw mobileError
      throw error
    }

    if (mobileResult?.plainLyrics) return mobileResult
    if (mobileError) throw mobileError
    return null
  }

  private webClientVersion(): string {
    const now = new Date(this.now())
    const year = now.getUTCFullYear()
    const month = String(now.getUTCMonth() + 1).padStart(2, '0')
    const day = String(now.getUTCDate()).padStart(2, '0')
    return `1.${year}${month}${day}.01.00`
  }

  private context(clientName: string, clientVersion: string): Record<string, unknown> {
    return {
      context: {
        client: {
          clientName,
          clientVersion,
          hl: 'en',
          gl: 'US',
        },
        user: {},
      },
    }
  }

  private async post(
    endpoint: 'next' | 'browse',
    body: Record<string, unknown>,
    deadline: number,
  ): Promise<unknown | null> {
    const remaining = deadline - this.now()
    if (remaining <= 0) {
      throw new LyricsUpstreamError('YouTube Music request timed out.')
    }

    let res: Response
    try {
      res = await this.fetchFn(`${this.baseUrl}/youtubei/v1/${endpoint}?prettyPrint=false`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Origin: 'https://music.youtube.com',
          'User-Agent': USER_AGENT,
          Cookie: 'SOCS=CAI',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(remaining),
      })
    } catch {
      throw new LyricsUpstreamError('Could not reach YouTube Music.')
    }

    if (res.status === 404) return null
    if (!res.ok) {
      throw new LyricsUpstreamError(`YouTube Music returned HTTP ${res.status}.`, {
        status: res.status,
      })
    }

    try {
      return await res.json()
    } catch {
      throw new LyricsUpstreamError('YouTube Music returned invalid JSON.')
    }
  }
}

import type { LyricLine } from '@music-in-sync/shared'
import { LYRICS } from '@music-in-sync/shared'
import { LyricsUpstreamError } from '../domain/errors'
import { normalizePlainLyrics } from '../domain/matching'

const DEFAULT_BASE_URL = 'https://music.youtube.com'
const ANDROID_MUSIC_VERSION = '7.21.50'
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:88.0) Gecko/20100101 Firefox/88.0'

export interface YouTubeLyricsResult {
  syncedLines: LyricLine[] | null
  plainLyrics: string | null
}

export interface YouTubeLyricsClientOptions {
  fetch?: typeof fetch
  baseUrl?: string
  timeoutMs?: number
  now?: () => number
}

function getObject(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

function getPath(value: unknown, path: Array<string | number>): unknown {
  let current: unknown = value
  for (const key of path) {
    if (typeof key === 'number') {
      if (!Array.isArray(current)) return undefined
      current = current[key]
    } else {
      const object = getObject(current)
      if (!object) return undefined
      current = object[key]
    }
  }
  return current
}

function runsText(value: unknown): string {
  if (!Array.isArray(value)) return ''
  return value
    .map((run) => {
      const text = getPath(run, ['text'])
      return typeof text === 'string' ? text : ''
    })
    .join('')
}

function parseTimeMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.round(value)
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed) && parsed >= 0) return Math.round(parsed)
  }
  return null
}

export function extractLyricsBrowseId(data: unknown): string | null {
  const tabs = getPath(data, [
    'contents',
    'singleColumnMusicWatchNextResultsRenderer',
    'tabbedRenderer',
    'watchNextTabbedResultsRenderer',
    'tabs',
  ])
  if (!Array.isArray(tabs)) return null

  for (const tab of tabs) {
    const tabRenderer = getPath(tab, ['tabRenderer'])
    if (getObject(tabRenderer)?.unselectable === true) continue

    const browseEndpoint = getPath(tabRenderer, ['endpoint', 'browseEndpoint'])
    const pageType = getPath(browseEndpoint, [
      'browseEndpointContextSupportedConfigs',
      'browseEndpointContextMusicConfig',
      'pageType',
    ])
    const browseId = getPath(browseEndpoint, ['browseId'])
    if (
      pageType === 'MUSIC_PAGE_TYPE_TRACK_LYRICS' &&
      typeof browseId === 'string' &&
      browseId.length > 0 &&
      browseId.length <= 200
    ) {
      return browseId
    }
  }
  return null
}

export function parseTimedLyricsBrowse(data: unknown): YouTubeLyricsResult | null {
  const lyricsData = getPath(data, [
    'contents',
    'elementRenderer',
    'newElement',
    'type',
    'componentType',
    'model',
    'timedLyricsModel',
    'lyricsData',
  ])
  const rawLines = getPath(lyricsData, ['timedLyricsData'])
  if (!Array.isArray(rawLines)) return null

  const texts: string[] = []
  const timedLines: LyricLine[] = []
  let allTimed = true

  for (const rawLine of rawLines) {
    const rawText = getPath(rawLine, ['lyricLine'])
    const text = typeof rawText === 'string' ? rawText.replace(/\s+/g, ' ').trim() : ''
    if (!text) continue

    texts.push(text)
    const startTime = parseTimeMs(getPath(rawLine, ['cueRange', 'startTimeMilliseconds']))
    const endTime = parseTimeMs(getPath(rawLine, ['cueRange', 'endTimeMilliseconds']))
    if (startTime === null || endTime === null || endTime < startTime) {
      allTimed = false
      continue
    }
    timedLines.push({ timeMs: startTime, text })
  }

  if (texts.length === 0) return null
  const plainLyrics = texts.join('\n')

  if (allTimed && timedLines.length === texts.length) {
    timedLines.sort((a, b) => a.timeMs - b.timeMs)
    return { syncedLines: timedLines, plainLyrics }
  }
  return { syncedLines: null, plainLyrics }
}

export function parsePlainLyricsBrowse(data: unknown): string | null {
  const shelfPaths: Array<Array<string | number>> = [
    ['contents', 'sectionListRenderer', 'contents', 0, 'musicDescriptionShelfRenderer'],
    [
      'contents',
      'singleColumnBrowseResultsRenderer',
      'tabs',
      0,
      'tabRenderer',
      'content',
      'sectionListRenderer',
      'contents',
      0,
      'musicDescriptionShelfRenderer',
    ],
  ]

  for (const path of shelfPaths) {
    const shelf = getPath(data, path)
    const text = normalizePlainLyrics(runsText(getPath(shelf, ['description', 'runs'])))
    if (text) return text
  }
  return null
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

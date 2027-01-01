import type { LyricLine } from '@music-in-sync/shared'
import { normalizePlainLyrics } from '../domain/lyrics-text'

export interface YouTubeLyricsResult {
  syncedLines: LyricLine[] | null
  plainLyrics: string | null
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

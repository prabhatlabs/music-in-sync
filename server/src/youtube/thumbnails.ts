import type { Thumbnail } from '@music-in-sync/shared'

export interface RawThumbnail {
  url?: string
  width?: number
  height?: number
}

const SM_FILE = 'mqdefault.jpg'
const SM_WIDTH = 320
const SM_HEIGHT = 180
const LG_FILE = 'maxresdefault.jpg'
const LG_WIDTH = 1280
const LG_HEIGHT = 720

function thumbnail(
  videoId: string,
  file: string,
  width: number,
  height: number,
  size: Thumbnail['size'],
): Thumbnail {
  return {
    url: `https://i.ytimg.com/vi/${videoId}/${file}`,
    width,
    height,
    size,
  }
}

export function defaultThumbnails(videoId: string): Thumbnail[] {
  return [
    thumbnail(videoId, SM_FILE, SM_WIDTH, SM_HEIGHT, 'sm'),
    thumbnail(videoId, LG_FILE, LG_WIDTH, LG_HEIGHT, 'lg'),
  ]
}

export function parseThumbnails(videoId: string, raw?: RawThumbnail[]): Thumbnail[] {
  const valid = (raw ?? []).filter(
    (item): item is { url: string; width: number; height: number } =>
      typeof item.url === 'string' &&
      item.url.length > 0 &&
      typeof item.width === 'number' &&
      item.width > 0 &&
      typeof item.height === 'number' &&
      item.height > 0,
  )
  if (valid.length === 0) return defaultThumbnails(videoId)

  const sorted = [...valid].sort((a, b) => a.width * a.height - b.width * b.height)
  const fallback = defaultThumbnails(videoId)
  const smDefault = fallback[0]!
  const lgDefault = fallback[1]!

  if (sorted.length === 1) {
    const only = sorted[0]!
    if (only.width >= 640) {
      return [smDefault, { ...only, size: 'lg' }]
    }
    return [{ ...only, size: 'sm' }, lgDefault]
  }

  const smallest = sorted[0]!
  const largest = sorted[sorted.length - 1]!
  return [
    { url: smallest.url, width: smallest.width, height: smallest.height, size: 'sm' },
    { url: largest.url, width: largest.width, height: largest.height, size: 'lg' },
  ]
}

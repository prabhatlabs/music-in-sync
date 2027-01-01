import { VIDEO_ID_PATTERN } from '@music-in-sync/shared'

export function parseVideoId(input: string): string | null {
  const value = input.trim()
  if (VIDEO_ID_PATTERN.test(value)) return value

  let url: URL
  try {
    url = new URL(value.startsWith('http') ? value : `https://${value}`)
  } catch {
    return null
  }

  const host = url.hostname.replace(/^www\./, '').toLowerCase()
  const segments = url.pathname.split('/').filter(Boolean)

  if (host === 'youtu.be') {
    const id = segments[0]
    return id && VIDEO_ID_PATTERN.test(id) ? id : null
  }

  if (
    host !== 'youtube.com' &&
    host !== 'm.youtube.com' &&
    host !== 'music.youtube.com' &&
    host !== 'youtube-nocookie.com'
  ) {
    return null
  }

  if (segments[0] === 'watch') {
    const id = url.searchParams.get('v')
    return id && VIDEO_ID_PATTERN.test(id) ? id : null
  }

  if (
    (segments[0] === 'embed' ||
      segments[0] === 'shorts' ||
      segments[0] === 'live' ||
      segments[0] === 'v') &&
    segments[1]
  ) {
    return VIDEO_ID_PATTERN.test(segments[1]) ? segments[1] : null
  }

  return null
}

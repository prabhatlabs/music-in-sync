import type { VideoMetadata } from '@music-in-sync/shared'
import { MEDIA } from '@music-in-sync/shared'
import { defaultThumbnails } from './thumbnails'

export function fetchMetadata(videoId: string): Promise<VideoMetadata> {
  return (async () => {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${videoId}`,
      )}&format=json`,
      { signal: AbortSignal.timeout(MEDIA.metadataTimeoutMs) },
    )
    if (!res.ok) throw new Error('Could not load video metadata from YouTube.')
    const data = (await res.json()) as {
      title?: string
      author_name?: string
      html?: string
    }
    const titleFromHtml = /title="([^"]+)"/.exec(data.html ?? '')?.[1]
    function decodeHtmlEntities(value: string): string {
      return value
        .replaceAll('&amp;', '&')
        .replaceAll('&quot;', '"')
        .replaceAll('&#39;', "'")
        .replaceAll('&lt;', '<')
        .replaceAll('&gt;', '>')
    }
    return {
      videoId,
      title: decodeHtmlEntities(data.title ?? titleFromHtml ?? videoId),
      artist: data.author_name ?? 'YouTube',
      thumbnail: defaultThumbnails(videoId),
    }
  })()
}

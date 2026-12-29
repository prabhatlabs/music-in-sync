import type { SearchResult } from '@music-in-sync/shared'
import { VIDEO_ID_PATTERN } from '@music-in-sync/shared'

interface InnertubeResponse {
  contents?: {
    twoColumnSearchResultsRenderer?: {
      primaryContents?: {
        sectionListRenderer?: {
          contents?: Array<{
            itemSectionRenderer?: {
              contents?: Array<{ videoRenderer?: VideoRenderer }>
            }
          }>
        }
      }
    }
  }
}

interface VideoRenderer {
  videoId?: string
  title?: { runs?: Array<{ text?: string }>; simpleText?: string }
  ownerText?: { runs?: Array<{ text?: string }> }
  shortBylineText?: { runs?: Array<{ text?: string }> }
  longBylineText?: { runs?: Array<{ text?: string }> }
  lengthText?: {
    simpleText?: string
    accessibility?: { accessibilityData?: { label?: string } }
  }
  thumbnail?: { thumbnails?: Array<{ url?: string }> }
}

const searchCache = new Map<string, { results: SearchResult[]; expires: number }>()
const CACHE_TTL_MS = 10 * 60 * 1000
const MAX_CACHE_ENTRIES = 200

export async function searchYouTube(query: string): Promise<SearchResult[]> {
  const key = query.trim().toLowerCase()
  if (!key) return []

  const cached = searchCache.get(key)
  if (cached && cached.expires > Date.now()) return cached.results

  const res = await fetch(
    'https://www.youtube.com/youtubei/v1/search?prettyPrint=false',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'WEB',
            clientVersion: '2.20250312.04.00',
            hl: 'en',
            gl: 'US',
          },
        },
        query: key,
      }),
      signal: AbortSignal.timeout(10000),
    },
  )
  if (!res.ok) throw new Error('YouTube search is temporarily unavailable.')

  const data = (await res.json()) as InnertubeResponse
  const sections =
    data.contents?.twoColumnSearchResultsRenderer?.primaryContents
      ?.sectionListRenderer?.contents ?? []

  const seen = new Set<string>()
  const results: SearchResult[] = []

  for (const section of sections) {
    for (const item of section.itemSectionRenderer?.contents ?? []) {
      const video = item.videoRenderer
      if (!video?.videoId || !VIDEO_ID_PATTERN.test(video.videoId)) continue
      if (seen.has(video.videoId)) continue
      seen.add(video.videoId)

      const title =
        video.title?.runs?.map((r) => r.text ?? '').join('') ??
        video.title?.simpleText ??
        video.videoId
      const artist =
        video.ownerText?.runs?.[0]?.text ??
        video.shortBylineText?.runs?.[0]?.text ??
        video.longBylineText?.runs?.[0]?.text ??
        'YouTube'
      const duration =
        video.lengthText?.simpleText ??
        video.lengthText?.accessibility?.accessibilityData?.label ??
        null
      const thumbnails = video.thumbnail?.thumbnails ?? []
      const thumbnail =
        thumbnails.at(-1)?.url ??
        `https://i.ytimg.com/vi/${video.videoId}/mqdefault.jpg`

      results.push({ videoId: video.videoId, title, artist, duration, thumbnail })
      if (results.length >= 12) break
    }
    if (results.length >= 12) break
  }

  if (searchCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = searchCache.keys().next().value
    if (oldest) searchCache.delete(oldest)
  }
  searchCache.set(key, { results, expires: Date.now() + CACHE_TTL_MS })
  return results
}

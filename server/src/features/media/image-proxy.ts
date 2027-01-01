import { APP, MEDIA } from '@music-in-sync/shared'

const YTIMG_HOST = /^(.*\.)?ytimg\.com$/i

/**
 * Fetch a YouTube thumbnail through the server. Only https ytimg hosts are
 * allowed; the response is returned immutable so browsers/CDNs can cache it.
 */
export async function proxyYouTubeImage(rawUrl: string): Promise<Response> {
  let target: URL
  try {
    target = new URL(rawUrl.trim())
  } catch {
    return new Response('Invalid image URL.', { status: 400 })
  }
  if (!YTIMG_HOST.test(target.hostname)) {
    return new Response('Image host is not allowed.', { status: 403 })
  }
  if (target.protocol !== 'https:') {
    return new Response('Only HTTPS images are allowed.', { status: 400 })
  }

  try {
    const res = await fetch(target.toString(), {
      signal: AbortSignal.timeout(MEDIA.imageTimeoutMs),
      headers: { 'User-Agent': APP.defaultUserAgent },
    })
    if (!res.ok) return new Response('Image not found.', { status: 502 })
    const contentType = res.headers.get('content-type') ?? 'image/jpeg'
    if (!contentType.startsWith('image/')) return new Response('Not an image.', { status: 502 })
    const body = await res.arrayBuffer()
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    console.error('[image]', error)
    return new Response('Could not load image.', { status: 502 })
  }
}

export function proxiedImage(url: string | null | undefined): string {
  if (!url) return ''
  if (url.startsWith('/api/image')) return url
  if (url.startsWith('data:') || url.startsWith('blob:')) return url
  try {
    const parsed = new URL(url, window.location.origin)
    if (parsed.origin === window.location.origin) return url
    return `/api/image?url=${encodeURIComponent(url)}`
  } catch {
    return url
  }
}
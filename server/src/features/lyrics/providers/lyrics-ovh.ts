import { LYRICS } from '@music-in-sync/shared'

export interface LyricsOvhClientOptions {
  fetch?: typeof fetch
  timeoutMs?: number
}

/** Lyrics.ovh is a plain-text-only fallback. */
export class LyricsOvhClient {
  private readonly fetchFn: typeof fetch
  private readonly timeoutMs: number

  constructor(options: LyricsOvhClientOptions = {}) {
    this.fetchFn = options.fetch ?? fetch
    this.timeoutMs = options.timeoutMs ?? LYRICS.ovhTimeoutMs
  }

  async getPlain(artist: string, title: string): Promise<string | null> {
    const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`
    const res = await this.fetchFn(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(this.timeoutMs),
    })

    if (res.status === 404) return null
    if (!res.ok) throw new Error(`Lyrics.ovh returned HTTP ${res.status}.`)

    const contentType = res.headers.get('content-type')?.toLowerCase() ?? ''
    if (!contentType.includes('application/json')) {
      throw new Error('Lyrics.ovh returned an unexpected response.')
    }

    const data = (await res.json()) as { lyrics?: unknown }
    if (typeof data.lyrics !== 'string') return null
    const text = data.lyrics.replace(/\r\n?/g, '\n').trim()
    return text.length > 0 ? text : null
  }
}

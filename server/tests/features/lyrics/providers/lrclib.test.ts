import { describe, expect, test } from 'bun:test'
import { LyricsUpstreamError } from '../../../../src/features/lyrics/domain/errors'
import { LrclibClient, parseRetryAfter } from '../../../../src/features/lyrics/providers/lrclib'

const record = {
  id: 42,
  trackName: 'Blinding Lights',
  artistName: 'The Weeknd',
  albumName: 'After Hours',
  duration: 200,
  instrumental: false,
  plainLyrics: 'Plain',
  syncedLyrics: '[00:01.00]Synced',
}

describe('parseRetryAfter', () => {
  test('parses seconds and HTTP dates', () => {
    expect(parseRetryAfter('12')).toBe(12)
    expect(parseRetryAfter(' 12 ')).toBe(12)
    expect(parseRetryAfter('Wed, 21 Oct 2015 07:28:00 GMT', Date.UTC(2015, 9, 21, 7, 27, 50))).toBe(10)
    expect(parseRetryAfter(null)).toBeUndefined()
    expect(parseRetryAfter('nonsense')).toBeUndefined()
  })
})

describe('LrclibClient', () => {
  test('calls /api/get with query params, User-Agent, and parses the record', async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = []
    const client = new LrclibClient({
      userAgent: 'music-in-sync/1.0 (https://example.test)',
      fetch: (async (input: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(input), init })
        return new Response(JSON.stringify(record), {
          headers: { 'content-type': 'application/json' },
        })
      }) as unknown as typeof fetch,
    })

    const result = await client.get({
      title: 'Blinding Lights',
      artist: 'The Weeknd',
      duration: 200,
    })

    expect(result).toEqual(record)
    expect(calls).toHaveLength(1)
    const url = new URL(calls[0]!.url)
    expect(url.origin + url.pathname).toBe('https://lrclib.net/api/get')
    expect(url.searchParams.get('track_name')).toBe('Blinding Lights')
    expect(url.searchParams.get('artist_name')).toBe('The Weeknd')
    expect(url.searchParams.get('duration')).toBe('200')
    const headers = calls[0]!.init?.headers as Record<string, string>
    expect(headers['User-Agent']).toBe('music-in-sync/1.0 (https://example.test)')
    expect(headers.Accept).toBe('application/json')
  })

  test('returns null for 404 on get and search', async () => {
    const client = new LrclibClient({
      fetch: (async () => new Response(null, { status: 404 })) as unknown as typeof fetch,
    })

    expect(await client.get({ title: 'T', artist: 'A', duration: 200 })).toBeNull()
    expect(await client.search({ title: 'T', artist: 'A' })).toEqual([])
  })

  test('parses and filters search results', async () => {
    const client = new LrclibClient({
      fetch: (async () =>
        new Response(
          JSON.stringify([
            record,
            { ...record, id: 43, duration: null },
            { ...record, id: 44, trackName: '' },
            null,
          ]),
          { headers: { 'content-type': 'application/json; charset=utf-8' } },
        )) as unknown as typeof fetch,
    })

    const results = await client.search({ title: 'Blinding Lights', artist: 'The Weeknd' })
    expect(results).toHaveLength(1)
    expect(results[0]?.id).toBe(42)
  })

  test('retries search title-only when the artist guess returns nothing', async () => {
    const calls: string[] = []
    const client = new LrclibClient({
      fetch: (async (input: string | URL | Request) => {
        const url = String(input)
        calls.push(url)
        const artist = new URL(url).searchParams.get('artist_name')
        return new Response(JSON.stringify(artist ? [] : [record]), {
          headers: { 'content-type': 'application/json' },
        })
      }) as unknown as typeof fetch,
    })

    const results = await client.search({
      title: 'Deewani Mastani',
      artist: 'Deepika Padukone, Shreya Ghosh',
    })

    expect(results).toHaveLength(1)
    expect(results[0]?.id).toBe(42)
    expect(calls).toHaveLength(2)
    expect(new URL(calls[1]!).searchParams.get('track_name')).toBe('Deewani Mastani')
    expect(new URL(calls[1]!).searchParams.get('artist_name')).toBe('')
  })

  test('maps 429 to retryable upstream error and defaults 503 delay', async () => {
    const limited = new LrclibClient({
      fetch: (async () =>
        new Response(null, { status: 429, headers: { 'retry-after': '7' } })) as unknown as typeof fetch,
    })
    let error: unknown
    try {
      await limited.search({ title: 'T', artist: 'A' })
    } catch (caught) {
      error = caught
    }
    expect(error).toBeInstanceOf(LyricsUpstreamError)
    expect((error as LyricsUpstreamError).status).toBe(429)
    expect((error as LyricsUpstreamError).retryAfterSeconds).toBe(7)

    const unavailable = new LrclibClient({
      fetch: (async () => new Response(null, { status: 503 })) as unknown as typeof fetch,
    })
    let secondError: unknown
    try {
      await unavailable.get({ title: 'T', artist: 'A', duration: 200 })
    } catch (caught) {
      secondError = caught
    }
    expect((secondError as LyricsUpstreamError).retryAfterSeconds).toBe(1)
  })

  test('rejects non-JSON and network failures as upstream errors', async () => {
    const html = new LrclibClient({
      fetch: (async () =>
        new Response('<html></html>', {
          headers: { 'content-type': 'text/html' },
        })) as unknown as typeof fetch,
    })
    await expect(html.search({ title: 'T', artist: 'A' })).rejects.toBeInstanceOf(
      LyricsUpstreamError,
    )

    const malformed = new LrclibClient({
      fetch: (async () =>
        new Response('not json', {
          headers: { 'content-type': 'application/json' },
        })) as unknown as typeof fetch,
    })
    await expect(malformed.search({ title: 'T', artist: 'A' })).rejects.toBeInstanceOf(
      LyricsUpstreamError,
    )

    const offline = new LrclibClient({
      fetch: (async () => {
        throw new TypeError('network down')
      }) as unknown as typeof fetch,
    })
    await expect(offline.search({ title: 'T', artist: 'A' })).rejects.toBeInstanceOf(
      LyricsUpstreamError,
    )
  })
})

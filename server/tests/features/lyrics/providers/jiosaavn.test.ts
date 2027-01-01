import { describe, expect, test } from 'bun:test'
import { LyricsUpstreamError } from '../../../../src/features/lyrics/domain/errors'
import { JioSaavnClient } from '../../../../src/features/lyrics/providers/jiosaavn'
import {
  extractJioSaavnLyrics,
  jioSaavnLyricsUrl,
  parseJioSaavnSearchResults,
  selectJioSaavnHits,
  type JioSaavnHit,
} from '../../../../src/features/lyrics/providers/jiosaavn-parser'
import type { TrackCandidate } from '../../../../src/features/lyrics/domain/types'

const candidate: TrackCandidate = { title: 'Meri Tarah Tum Bhi', artist: 'Alka Yagnik, Babul Supriyo' }

function hit(overrides: Partial<JioSaavnHit> = {}): JioSaavnHit {
  return {
    id: 'rHC7-drN',
    title: 'Meri Tarah Tum Bhi',
    artistName: 'Alka Yagnik, Babul Supriyo',
    duration: 298,
    hasLyrics: true,
    permaUrl: 'https://www.jiosaavn.com/song/meri-tarah-tum-bhi/AiAoBllURX0',
    ...overrides,
  }
}

function searchHit(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'rHC7-drN',
    title: 'Meri Tarah Tum Bhi',
    perma_url: 'https://www.jiosaavn.com/song/meri-tarah-tum-bhi/AiAoBllURX0',
    more_info: {
      duration: '298',
      has_lyrics: 'true',
      music: 'Alka Yagnik, Babul Supriyo, Sajid Khan, Wajid Khan',
      artistMap: {
        primary_artists: [
          { name: 'Alka Yagnik' },
          { name: 'Babul Supriyo' },
        ],
      },
    },
    ...overrides,
  }
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function lyricsHtml(plainLyrics: string): string {
  return `<html><body><script>window.__INITIAL_DATA__ = {"song":${JSON.stringify({
    lyrics: { content: plainLyrics },
  })}};</script></body></html>`
}

function fakeFetch(options: {
  search?: (url: string) => Response
  lyricsByToken?: Record<string, () => Response>
}): { fetchFn: typeof fetch; urls: string[] } {
  const urls: string[] = []
  const fetchFn = (async (input: unknown) => {
    const url = String(input)
    urls.push(url)
    if (url.includes('__call=search.getResults')) {
      return options.search ? options.search(url) : jsonResponse({ total: 0, start: 1, results: [] })
    }
    const token = url.split('/').filter(Boolean).at(-1) ?? ''
    const handler = options.lyricsByToken?.[token]
    return handler ? handler() : new Response('Not found', { status: 404 })
  }) as typeof fetch
  return { fetchFn, urls }
}

function client(fetchFn: typeof fetch): JioSaavnClient {
  return new JioSaavnClient({ fetch: fetchFn, timeoutMs: 5_000, now: () => 0 })
}

describe('parseJioSaavnSearchResults', () => {
  test('parses hits, joining primary artists and converting durations', () => {
    const hits = parseJioSaavnSearchResults({ total: 1, results: [searchHit()] })
    expect(hits).toEqual([
      {
        id: 'rHC7-drN',
        title: 'Meri Tarah Tum Bhi',
        artistName: 'Alka Yagnik, Babul Supriyo',
        duration: 298,
        hasLyrics: true,
        permaUrl: 'https://www.jiosaavn.com/song/meri-tarah-tum-bhi/AiAoBllURX0',
      },
    ])
  })

  test('skips malformed entries and reads boolean has_lyrics', () => {
    const noLyrics = searchHit({
      id: 'x1',
      more_info: { duration: 200, has_lyrics: true, artistMap: { primary_artists: [{ name: 'A' }] } },
    })
    const hits = parseJioSaavnSearchResults({
      results: [null, { id: 'missing-title' }, searchHit({ id: '' }), noLyrics],
    })
    expect(hits).toHaveLength(1)
    expect(hits[0]).toMatchObject({ id: 'x1', duration: 200, hasLyrics: true })
  })

  test('returns no hits for unexpected payloads', () => {
    expect(parseJioSaavnSearchResults(null)).toEqual([])
    expect(parseJioSaavnSearchResults({ results: 'nope' })).toEqual([])
  })
})

describe('selectJioSaavnHits', () => {
  test('ranks the exact match above same-artist versions', () => {
    const remix = hit({
      id: 'remix',
      title: 'Meri Tarah Tum Bhi (Remix)',
      duration: 272,
      permaUrl: 'https://www.jiosaavn.com/song/meri-tarah-tum-bhi-remix/TOKremix',
    })
    const jhankar = hit({
      id: 'jhankar',
      title: 'Meri Tarah Tum Bhi (Jhankar)',
      duration: 297,
      permaUrl: 'https://www.jiosaavn.com/song/meri-tarah-tum-bhi-jhankar/TOKjhankar',
    })
    const ranked = selectJioSaavnHits([remix, hit(), jhankar], candidate, 298)
    expect(ranked.map((entry) => entry.id)).toEqual(['rHC7-drN', 'jhankar', 'remix'])
  })

  test('rejects hits without lyrics or with a mismatched artist', () => {
    const ranked = selectJioSaavnHits(
      [
        hit({ hasLyrics: false }),
        hit({ id: 'wrong', artistName: 'Jyoti Jha', title: 'Meri Tarah Tum Bhi Kabhi' }),
      ],
      candidate,
      298,
    )
    expect(ranked).toEqual([])
  })
})

describe('jioSaavnLyricsUrl', () => {
  test('rewrites a song perma-url to the lyrics page, keeping the token', () => {
    expect(jioSaavnLyricsUrl(hit().permaUrl)).toBe(
      'https://www.jiosaavn.com/lyrics/meri-tarah-tum-bhi-lyrics/AiAoBllURX0',
    )
    expect(jioSaavnLyricsUrl('not a url')).toBeNull()
    expect(jioSaavnLyricsUrl('https://www.jiosaavn.com/song/only-slug')).toBeNull()
  })
})

describe('extractJioSaavnLyrics', () => {
  test('decodes lyrics.content and trims trailing blank lines', () => {
    const html = '<script>{"lyrics":{"content":"A\\u002FB line\\nSecond line\\n\\n\\n"}}</script>'
    expect(extractJioSaavnLyrics(html)).toBe('A/B line\nSecond line')
  })

  test('falls back to the rendered lyrics block', () => {
    const html =
      '<div class="lyrics banner"><h2>Song Lyrics</h2><div><p>' +
      '<span>First line<br/></span><span><br/></span><span>Second &amp; line<br/></span>' +
      '</p><p><strong>Lyrics powered by JioSaavn<br/></strong></p></div></div>'
    expect(extractJioSaavnLyrics(html)).toBe('First line\n\nSecond & line')
  })

  test('returns null when no lyrics are present', () => {
    expect(extractJioSaavnLyrics('<html><body>Nothing here</body></html>')).toBeNull()
  })
})

describe('JioSaavnClient.getLyrics', () => {
  test('searches by title and artist, then fetches the winner page', async () => {
    const { fetchFn, urls } = fakeFetch({
      search: () =>
        jsonResponse({
          total: 2,
          start: 1,
          results: [
            searchHit({
              id: 'jhankar',
              title: 'Meri Tarah Tum Bhi (Jhankar)',
              perma_url: 'https://www.jiosaavn.com/song/meri-tarah-tum-bhi-jhankar/TOKjhankar',
              more_info: {
                duration: '297',
                has_lyrics: 'true',
                artistMap: { primary_artists: [{ name: 'Alka Yagnik' }, { name: 'Babul Supriyo' }] },
              },
            }),
            searchHit(),
          ],
        }),
      lyricsByToken: {
        AiAoBllURX0: () =>
          new Response(lyricsHtml('First synthetic line\nSecond synthetic line\n\n'), {
            headers: { 'content-type': 'text/html' },
          }),
      },
    })

    const result = await client(fetchFn).getLyrics(candidate, 298)

    expect(result).toEqual({
      trackName: 'Meri Tarah Tum Bhi',
      artistName: 'Alka Yagnik, Babul Supriyo',
      plainLyrics: 'First synthetic line\nSecond synthetic line',
      duration: 298,
    })
    expect(urls).toHaveLength(2)
    const searchUrl = new URL(urls[0]!)
    expect(searchUrl.pathname).toBe('/api.php')
    expect(searchUrl.searchParams.get('__call')).toBe('search.getResults')
    expect(searchUrl.searchParams.get('ctx')).toBe('web6dot0')
    expect(searchUrl.searchParams.get('n')).toBe('20')
    expect(searchUrl.searchParams.get('q')).toBe('Meri Tarah Tum Bhi Alka Yagnik, Babul Supriyo')
    expect(urls[1]).toContain('/lyrics/meri-tarah-tum-bhi-lyrics/AiAoBllURX0')
  })

  test('tries the runner-up when the winner page has no lyrics', async () => {
    const { fetchFn, urls } = fakeFetch({
      search: () =>
        jsonResponse({
          results: [
            searchHit(),
            searchHit({
              id: 'jhankar',
              title: 'Meri Tarah Tum Bhi (Jhankar)',
              perma_url: 'https://www.jiosaavn.com/song/meri-tarah-tum-bhi-jhankar/TOKjhankar',
              more_info: {
                duration: '297',
                has_lyrics: 'true',
                artistMap: { primary_artists: [{ name: 'Alka Yagnik' }, { name: 'Babul Supriyo' }] },
              },
            }),
          ],
        }),
      lyricsByToken: {
        AiAoBllURX0: () => new Response('<html>no lyrics</html>', { headers: { 'content-type': 'text/html' } }),
        TOKjhankar: () =>
          new Response(lyricsHtml('Runner up line'), { headers: { 'content-type': 'text/html' } }),
      },
    })

    const result = await client(fetchFn).getLyrics(candidate, 298)

    expect(result).toMatchObject({ trackName: 'Meri Tarah Tum Bhi (Jhankar)', plainLyrics: 'Runner up line' })
    expect(urls.filter((url) => url.includes('/lyrics/'))).toHaveLength(2)
  })

  test('returns null without fetching when no hit passes matching', async () => {
    const { fetchFn, urls } = fakeFetch({
      search: () =>
        jsonResponse({
          results: [
            searchHit({
              id: 'wrong',
              title: 'Meri Tarah Tum Bhi Kabhi',
              more_info: {
                duration: '212',
                has_lyrics: 'false',
                artistMap: { primary_artists: [{ name: 'Jyoti Jha' }] },
              },
            }),
          ],
        }),
    })

    expect(await client(fetchFn).getLyrics(candidate, 298)).toBeNull()
    // Both the title+artist search and the title-only retry ran, with no
    // lyrics-page fetch.
    expect(urls).toHaveLength(2)
    expect(urls.every((url) => url.includes('__call=search.getResults'))).toBe(true)
  })

  test('retries with the clean title alone when the artist guess matches nothing', async () => {
    const messyCandidate = {
      title: 'Deewani Mastani',
      artist: 'Deepika Padukone, Shreya Ghosh',
      artistHints: ['Deepika Padukone', 'Shreya Ghosh'],
    }
    const wrongArtistHit = searchHit({
      id: 'wrong',
      title: 'Deewani Mastani',
      perma_url: 'https://www.jiosaavn.com/song/deewani-mastani/TOKwrong',
      more_info: {
        duration: '261',
        has_lyrics: 'true',
        artistMap: { primary_artists: [{ name: 'Someone Else' }] },
      },
    })
    const exactHit = searchHit({
      id: 'exact',
      title: 'Deewani Mastani',
      perma_url: 'https://www.jiosaavn.com/song/deewani-mastani/TOKexact',
      more_info: {
        duration: '261',
        has_lyrics: 'true',
        artistMap: { primary_artists: [{ name: 'Shreya Ghoshal' }] },
      },
    })
    const { fetchFn, urls } = fakeFetch({
      search: (url) => {
        const q = new URL(url).searchParams.get('q')
        return jsonResponse({ results: q === 'Deewani Mastani' ? [exactHit] : [wrongArtistHit] })
      },
      lyricsByToken: {
        TOKexact: () =>
          new Response(lyricsHtml('Synthetic roman line'), {
            headers: { 'content-type': 'text/html' },
          }),
      },
    })

    const result = await client(fetchFn).getLyrics(messyCandidate, 261)

    expect(result).toMatchObject({
      trackName: 'Deewani Mastani',
      artistName: 'Shreya Ghoshal',
      plainLyrics: 'Synthetic roman line',
    })
    const queries = urls
      .filter((url) => url.includes('__call=search.getResults'))
      .map((url) => new URL(url).searchParams.get('q'))
    expect(queries).toEqual([
      'Deewani Mastani Deepika Padukone, Shreya Ghosh',
      'Deewani Mastani',
    ])
  })

  test('surfaces search HTTP failures as upstream errors', async () => {
    const { fetchFn } = fakeFetch({
      search: () => new Response('boom', { status: 500 }),
    })
    await expect(client(fetchFn).getLyrics(candidate, 298)).rejects.toBeInstanceOf(
      LyricsUpstreamError,
    )
  })
})

import { describe, expect, test } from 'bun:test'
import { LyricsUpstreamError } from '../../../../src/features/lyrics/domain/errors'
import { YouTubeLyricsClient } from '../../../../src/features/lyrics/providers/youtube-music'
import {
  extractLyricsBrowseId,
  parsePlainLyricsBrowse,
  parseTimedLyricsBrowse,
} from '../../../../src/features/lyrics/providers/youtube-music-parser'

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function nextResponse(): unknown {
  return {
    contents: {
      singleColumnMusicWatchNextResultsRenderer: {
        tabbedRenderer: {
          watchNextTabbedResultsRenderer: {
            tabs: [
              {
                tabRenderer: {
                  title: 'Up next',
                  endpoint: {
                    browseEndpoint: {
                      browseId: 'RDAMVMvideo12345',
                      browseEndpointContextSupportedConfigs: {
                        browseEndpointContextMusicConfig: {
                          pageType: 'MUSIC_PAGE_TYPE_TRACK_RELATED',
                        },
                      },
                    },
                  },
                },
              },
              {
                tabRenderer: {
                  title: 'Lyrics',
                  endpoint: {
                    browseEndpoint: {
                      browseId: 'MPLYt_test123',
                      browseEndpointContextSupportedConfigs: {
                        browseEndpointContextMusicConfig: {
                          pageType: 'MUSIC_PAGE_TYPE_TRACK_LYRICS',
                        },
                      },
                    },
                  },
                },
              },
            ],
          },
        },
      },
    },
  }
}

function timedResponse(lines: unknown[]): unknown {
  return {
    contents: {
      elementRenderer: {
        newElement: {
          type: {
            componentType: {
              model: {
                timedLyricsModel: {
                  lyricsData: {
                    sourceMessage: 'Source: LyricFind',
                    timedLyricsData: lines,
                  },
                },
              },
            },
          },
        },
      },
    },
  }
}

function plainResponse(text: string): unknown {
  return {
    contents: {
      sectionListRenderer: {
        contents: [
          {
            musicDescriptionShelfRenderer: {
              description: {
                runs: [{ text }],
              },
              footer: {
                runs: [{ text: 'Source: Musixmatch' }],
              },
            },
          },
        ],
      },
    },
  }
}

function clientWithFetch(
  handler: (url: string, init: RequestInit | undefined) => Promise<Response>,
  options: { timeoutMs?: number; now?: () => number } = {},
): { client: YouTubeLyricsClient; calls: Array<{ url: string; init: RequestInit | undefined }> } {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = []
  const client = new YouTubeLyricsClient({
    ...options,
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push({ url, init })
      return handler(url, init)
    }) as unknown as typeof fetch,
  })
  return { client, calls }
}

describe('YouTube Music lyrics parsing', () => {
  test('extracts the lyrics browse ID from the watch next tabs', () => {
    expect(extractLyricsBrowseId(nextResponse())).toBe('MPLYt_test123')
    expect(extractLyricsBrowseId({ contents: {} })).toBeNull()
  })

  test('parses timed lines sorted by start time', () => {
    const result = parseTimedLyricsBrowse(
      timedResponse([
        {
          lyricLine: 'First line',
          cueRange: { startTimeMilliseconds: '1000', endTimeMilliseconds: '2000' },
        },
        { lyricLine: '' },
        {
          lyricLine: 'Second line',
          cueRange: { startTimeMilliseconds: 500, endTimeMilliseconds: 1000 },
        },
      ]),
    )

    expect(result).toEqual({
      syncedLines: [
        { timeMs: 500, text: 'Second line' },
        { timeMs: 1000, text: 'First line' },
      ],
      plainLyrics: 'First line\nSecond line',
    })
  })

  test('treats lines without complete timestamps as plain lyrics', () => {
    const result = parseTimedLyricsBrowse(
      timedResponse([
        {
          lyricLine: 'Line one',
          cueRange: { startTimeMilliseconds: '1000' },
        },
        { lyricLine: 'Line two' },
      ]),
    )

    expect(result).toEqual({
      syncedLines: null,
      plainLyrics: 'Line one\nLine two',
    })

    const missingEnd = parseTimedLyricsBrowse(
      timedResponse([
        {
          lyricLine: 'Line one',
          cueRange: { startTimeMilliseconds: '1000' },
        },
        {
          lyricLine: 'Line two',
          cueRange: { startTimeMilliseconds: '2000', endTimeMilliseconds: '3000' },
        },
      ]),
    )
    expect(missingEnd).toEqual({
      syncedLines: null,
      plainLyrics: 'Line one\nLine two',
    })
  })

  test('parses plain browse responses in both known container shapes', () => {
    expect(parsePlainLyricsBrowse(plainResponse('Plain from section list'))).toBe(
      'Plain from section list',
    )

    const wrapped = {
      contents: {
        singleColumnBrowseResultsRenderer: {
          tabs: [
            {
              tabRenderer: {
                content: {
                  sectionListRenderer: {
                    contents: [
                      {
                        musicDescriptionShelfRenderer: {
                          description: { runs: [{ text: 'Plain from tab' }] },
                        },
                      },
                    ],
                  },
                },
              },
            },
          ],
        },
      },
    }
    expect(parsePlainLyricsBrowse(wrapped)).toBe('Plain from tab')
  })
})

describe('YouTubeLyricsClient', () => {
  test('resolves timed lyrics through next + mobile browse', async () => {
    const { client, calls } = clientWithFetch(async (url) => {
      if (url.includes('/next?')) return jsonResponse(nextResponse())
      return jsonResponse(
        timedResponse([
          {
            lyricLine: 'Hello',
            cueRange: { startTimeMilliseconds: '500', endTimeMilliseconds: '1500' },
          },
          {
            lyricLine: 'World',
            cueRange: { startTimeMilliseconds: '2000', endTimeMilliseconds: '3000' },
          },
        ]),
      )
    }, { now: () => Date.UTC(2026, 11, 31) })

    const result = await client.getLyrics('dQw4w9WgXcQ')

    expect(result).toEqual({
      syncedLines: [
        { timeMs: 500, text: 'Hello' },
        { timeMs: 2000, text: 'World' },
      ],
      plainLyrics: 'Hello\nWorld',
    })
    expect(calls).toHaveLength(2)

    expect(calls[0]!.url).toBe('https://music.youtube.com/youtubei/v1/next?prettyPrint=false')
    const nextBody = JSON.parse(String(calls[0]!.init?.body)) as {
      videoId: string
      context: { client: { clientName: string; clientVersion: string } }
    }
    expect(nextBody.videoId).toBe('dQw4w9WgXcQ')
    expect(nextBody.context.client).toMatchObject({
      clientName: 'WEB_REMIX',
      clientVersion: '1.20261231.01.00',
    })

    expect(calls[1]!.url).toBe('https://music.youtube.com/youtubei/v1/browse?prettyPrint=false')
    const browseBody = JSON.parse(String(calls[1]!.init?.body)) as {
      browseId: string
      context: { client: { clientName: string; clientVersion: string } }
    }
    expect(browseBody.browseId).toBe('MPLYt_test123')
    expect(browseBody.context.client).toMatchObject({
      clientName: 'ANDROID_MUSIC',
      clientVersion: '7.21.50',
    })
    const headers = calls[0]!.init?.headers as Record<string, string>
    expect(headers['User-Agent']).toContain('Mozilla/5.0')
    expect(headers.Origin).toBe('https://music.youtube.com')
  })

  test('uses web plain lyrics when the mobile response has no timed lines', async () => {
    const { client, calls } = clientWithFetch(async (url, init) => {
      if (url.includes('/next?')) return jsonResponse(nextResponse())
      const body = JSON.parse(String(init?.body)) as {
        context: { client: { clientName: string } }
      }
      if (body.context.client.clientName === 'ANDROID_MUSIC') {
        return jsonResponse(
          timedResponse([{ lyricLine: 'No timing one' }, { lyricLine: 'No timing two' }]),
        )
      }
      return jsonResponse(plainResponse('Web plain lyrics'))
    })

    expect(await client.getLyrics('dQw4w9WgXcQ')).toEqual({
      syncedLines: null,
      plainLyrics: 'Web plain lyrics',
    })
    expect(calls).toHaveLength(3)
  })

  test('keeps mobile plain lyrics when the web request fails', async () => {
    const { client, calls } = clientWithFetch(async (url, init) => {
      if (url.includes('/next?')) return jsonResponse(nextResponse())
      const body = JSON.parse(String(init?.body)) as {
        context: { client: { clientName: string } }
      }
      if (body.context.client.clientName === 'WEB_REMIX') {
        return new Response(null, { status: 500 })
      }
      return jsonResponse(
        timedResponse([{ lyricLine: 'No timing one' }, { lyricLine: 'No timing two' }]),
      )
    })

    expect(await client.getLyrics('dQw4w9WgXcQ')).toEqual({
      syncedLines: null,
      plainLyrics: 'No timing one\nNo timing two',
    })
    expect(calls).toHaveLength(3)
  })

  test('falls back to web plain lyrics when mobile browse fails', async () => {
    const { client, calls } = clientWithFetch(async (url, init) => {
      if (url.includes('/next?')) return jsonResponse(nextResponse())
      const body = JSON.parse(String(init?.body)) as {
        context: { client: { clientName: string } }
      }
      if (body.context.client.clientName === 'ANDROID_MUSIC') {
        return new Response(null, { status: 500 })
      }
      return jsonResponse(plainResponse('Web plain lyrics'))
    })

    expect(await client.getLyrics('dQw4w9WgXcQ')).toEqual({
      syncedLines: null,
      plainLyrics: 'Web plain lyrics',
    })
    expect(calls).toHaveLength(3)
  })

  test('returns null when the video has no lyrics tab', async () => {
    const noLyrics = {
      contents: {
        singleColumnMusicWatchNextResultsRenderer: {
          tabbedRenderer: { watchNextTabbedResultsRenderer: { tabs: [] } },
        },
      },
    }
    const { client, calls } = clientWithFetch(async () => jsonResponse(noLyrics))

    expect(await client.getLyrics('dQw4w9WgXcQ')).toBeNull()
    expect(calls).toHaveLength(1)
  })

  test('returns null when neither mobile nor web browse has lyrics', async () => {
    const { client, calls } = clientWithFetch(async (url) => {
      if (url.includes('/next?')) return jsonResponse(nextResponse())
      return jsonResponse({ contents: {} })
    })

    expect(await client.getLyrics('dQw4w9WgXcQ')).toBeNull()
    expect(calls).toHaveLength(3)
  })

  test('throws upstream errors for HTTP and network failures', async () => {
    const httpError = clientWithFetch(async () => new Response(null, { status: 500 }))
    await expect(httpError.client.getLyrics('dQw4w9WgXcQ')).rejects.toBeInstanceOf(
      LyricsUpstreamError,
    )

    const networkError = clientWithFetch(async () => {
      throw new TypeError('offline')
    })
    await expect(networkError.client.getLyrics('dQw4w9WgXcQ')).rejects.toBeInstanceOf(
      LyricsUpstreamError,
    )

    const invalidJson = clientWithFetch(
      async () => new Response('not json', { headers: { 'content-type': 'application/json' } }),
    )
    await expect(invalidJson.client.getLyrics('dQw4w9WgXcQ')).rejects.toBeInstanceOf(
      LyricsUpstreamError,
    )
  })

  test('enforces the overall timeout budget across requests', async () => {
    let now = 0
    const { client, calls } = clientWithFetch(
      async () => {
        now += 8_000
        return jsonResponse(nextResponse())
      },
      { timeoutMs: 7_000, now: () => now },
    )

    await expect(client.getLyrics('dQw4w9WgXcQ')).rejects.toBeInstanceOf(LyricsUpstreamError)
    expect(calls).toHaveLength(1)
  })
})

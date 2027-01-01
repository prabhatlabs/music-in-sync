export interface LyricsLookup {
  title: string
  artist: string
  duration: number
  videoId?: string
}

export interface TrackCandidate {
  title: string
  artist: string
  /**
   * Individual plausible artist names extracted from a messy YouTube title
   * (one per pipe segment, plus the channel). Matching scores against the
   * best hint instead of one diluted joined string; `artist` remains the
   * primary value used for provider search params.
   */
  artistHints?: string[]
}

export interface LrclibRecord {
  id: number
  trackName: string
  artistName: string
  albumName: string
  duration: number
  instrumental: boolean
  plainLyrics: string | null
  syncedLyrics: string | null
}

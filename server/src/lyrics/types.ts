export interface LyricsLookup {
  title: string
  artist: string
  duration: number
  videoId?: string
}

/**
 * The provider record/candidate the pipeline actually matched, carried
 * alongside the final LyricsResult so the persistent store can anchor keys
 * on the matched record (its duration is the tolerance anchor), not on the
 * raw query. Internal only; never sent to clients.
 */
export interface MatchedTrack {
  candidate: TrackCandidate
  /** Canonical provider track title (result trackName for fallback providers). */
  trackName: string
  artistName: string
  /** Matched record duration in seconds (observed query duration when the
   *  provider supplies none, e.g. YouTube Music / Lyrics.ovh). */
  durationSeconds: number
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

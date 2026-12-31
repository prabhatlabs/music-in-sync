export interface LyricsLookup {
  title: string
  artist: string
  duration: number
  videoId?: string
}

export interface TrackCandidate {
  title: string
  artist: string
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

export interface LyricsUpstreamErrorOptions {
  status?: number
  retryAfterSeconds?: number
}

/** LRCLIB could not be reached or asked the caller to back off. */
export class LyricsUpstreamError extends Error {
  readonly status: number | undefined
  readonly retryAfterSeconds: number | undefined

  constructor(message: string, options: LyricsUpstreamErrorOptions = {}) {
    super(message)
    this.name = 'LyricsUpstreamError'
    this.status = options.status
    this.retryAfterSeconds = options.retryAfterSeconds
  }
}

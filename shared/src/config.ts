export const CONTROL_MODES = ['all', 'host'] as const
export type ControlMode = (typeof CONTROL_MODES)[number]

/** Room format, capacity, and naming rules shared by UI, protocol, and storage. */
export const ROOM = {
  code: {
    length: 6,
    minLength: 4,
    maxLength: 8,
    characters: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  },
  members: {
    min: 2,
    default: 5,
    max: 10,
  },
  name: {
    maxLength: 24,
    default: 'Guest',
  },
  emptyTtlMs: 60_000,
} as const

/** Initial state for a newly created room, also used when hydrating legacy data. */
export const ROOM_DEFAULTS = {
  maxMembers: ROOM.members.default,
  controlMode: 'all',
  autoplay: true,
  loopQueue: false,
} as const satisfies {
  maxMembers: number
  controlMode: ControlMode
  autoplay: boolean
  loopQueue: boolean
}

/** Bounds for fields accepted over the WebSocket protocol. */
export const PROTOCOL_LIMITS = {
  clientId: {
    minLength: 8,
    maxLength: 64,
  },
  playbackPositionMaxSeconds: 86_400,
  playlist: {
    titleMaxLength: 200,
    artistMaxLength: 120,
    durationMaxLength: 20,
    thumbnailsMax: 2,
    moveIndexMax: 1000,
  },
} as const

/** Validation rules for the HTTP lyrics endpoint. */
export const LYRICS_LIMITS = {
  titleMaxLength: 200,
  artistMaxLength: 160,
  durationMinSeconds: 1,
  durationMaxSeconds: 3600,
} as const

export const SEARCH = {
  minQueryLength: 2,
  autoDelayMs: 2_000,
  maxResults: 12,
  cacheTtlMs: 10 * 60 * 1000,
  maxCacheEntries: 200,
  requestTimeoutMs: 10_000,
} as const

export const MEDIA = {
  metadataTimeoutMs: 8_000,
  imageTimeoutMs: 10_000,
} as const

export const APP = {
  defaultUserAgent: 'music-in-sync/1.0',
} as const

/** Server-owned room/sync protocol timing. */
export const SYNC = {
  serverTickMs: 1_000,
  seekBarrierTimeoutMs: 8_000,
  reportCorrectMinIntervalMs: 5_000,
  reportDriftPlayingS: 3.0,
  reportDriftPausedS: 1.5,
} as const

export const CONNECTION = {
  pingIntervalMs: 4_000,
  reconnectMinDelayMs: 1_000,
  reconnectMaxDelayMs: 8_000,
} as const

/** Client player reconciliation tuning. */
export const PLAYER = {
  /** Wait after any seek before seeking again (YouTube re-buffers). */
  seekSettleMs: 8_000,
  /** Minimum delay between same-anchor gross-drift recovery seeks. */
  recoveryCooldownMs: 8_000,
  anchorThresholdPlayingS: 1.0,
  anchorThresholdPausedS: 0.35,
  recoveryDriftPlayingS: 2.0,
  recoveryDriftPausedS: 2.0,
  playPauseMinIntervalMs: 2_000,
  /** Lead a playing seek by a typical buffering freeze so tabs land in sync. */
  seekLeadS: 0.75,
  /** YouTube embed errors that block playback outright (others are transient). */
  embedBlockedErrorCodes: [101, 150, 100, 2],
  reportMinIntervalMs: 3_000,
  reportDriftThresholdS: 1.0,
  seekingStaleMs: 3_000,
  forcedGrossPlayingS: 6.0,
  forcedGrossPausedS: 3.0,
  /** Near-end fallback for a missed YouTube `ended` event. */
  trackEndEpsilonS: 1.5,
  /** How close a paused tab must be to ack a seek barrier. */
  seekArrivalToleranceS: 0.75,
  unexpectedActionWindowMs: 1_500,
  wrongSourceGraceMs: 2_500,
  pausedRecoveryCooldownMs: 3_000,
  displayDriftThresholdS: 0.8,
  /** Manual force-sync (header button): seek this tab when drift exceeds this. */
  manualForceThresholdS: 0.35,
  /** Minimum delay between manual force-sync clicks (anti spam-click loop). */
  manualForceCooldownMs: 3_000,
  updateIntervalMs: 500,
} as const

/** Server-side lyrics lookup caching, throttling, and provider timeouts. */
export const LYRICS = {
  syncDurationToleranceS: 2,
  /** Duration window pre-expanded into DB lookup keys for plain/instrumental
   *  results. Mirrors the 30s cap on the plain/instrumental ranking penalty
   *  in matching (synced results use syncDurationToleranceS instead). */
  plainDurationWindowS: 30,
  requestGapMs: 250,
  resultTtlMs: 12 * 60 * 60 * 1000,
  notFoundTtlMs: 10 * 60 * 1000,
  maxCacheEntries: 500,
  retryJitterRatio: 0.3,
  lrclibTimeoutMs: 8_000,
  jioSaavnTimeoutMs: 8_000,
  youtubeTimeoutMs: 7_000,
  ovhTimeoutMs: 7_000,
} as const

export function isEmbedBlockedError(code: number | null): boolean {
  return (
    code !== null &&
    (PLAYER.embedBlockedErrorCodes as readonly number[]).includes(code)
  )
}

export const ROOM_CODE_PATTERN = new RegExp(
  `^[A-Z0-9]{${ROOM.code.minLength},${ROOM.code.maxLength}}$`,
)

export function isValidRoomCode(value: string): boolean {
  return ROOM_CODE_PATTERN.test(value)
}

export function normalizeRoomCode(value: string): string {
  return value.trim().toUpperCase()
}

/** Clamp a requested capacity to the allowed range, falling back to the default. */
export function clampMaxMembers(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return ROOM.members.default
  }
  return Math.max(ROOM.members.min, Math.min(ROOM.members.max, Math.round(value)))
}

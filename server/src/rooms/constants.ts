import { EMPTY_ROOM_TTL_MS } from '../data/keys'

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const ROOM_GRACE_MS = EMPTY_ROOM_TTL_MS
export const REPORT_CORRECT_MIN_INTERVAL_MS = 5_000
export const REPORT_DRIFT_PLAYING_S = 3.0
export const REPORT_DRIFT_PAUSED_S = 1.5
/** Max time a playing-state seek stays paused waiting for every client to
 *  report it has converged on the seek target; then resume regardless. */
export const SEEK_BARRIER_TIMEOUT_MS = 8_000

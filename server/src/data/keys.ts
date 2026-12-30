/** Namespace for every key this app writes to Redis. */
export const KEY_PREFIX = 'mis'

/** Empty rooms expire after this long (matches the in-memory room grace window). */
export const EMPTY_ROOM_TTL_MS = 60_000

export function roomKey(code: string): string {
  return `${KEY_PREFIX}:room:${code.toUpperCase()}`
}

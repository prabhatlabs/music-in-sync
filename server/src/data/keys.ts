/** Namespace for every key this app writes to Redis. */
export const KEY_PREFIX = 'mis'

export function roomKey(code: string): string {
  return `${KEY_PREFIX}:room:${code.toUpperCase()}`
}

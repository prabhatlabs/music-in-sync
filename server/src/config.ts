export function getPort(): number {
  return Number(process.env.PORT ?? 3000)
}

export type RedisConfig =
  | { url: string }
  | {
      host: string
      port: number
      username: string | undefined
      password: string | undefined
      /** Use TLS (`rediss://`). Required by some managed Redis providers. */
      tls: boolean
    }

/**
 * Redis connection settings from env. Returns null when neither REDIS_URL nor
 * REDIS_HOST is set, which makes the server use in-memory storage.
 */
export function getRedisConfig(): RedisConfig | null {
  const url = process.env.REDIS_URL?.trim()
  if (url) return { url }

  const host = process.env.REDIS_HOST?.trim()
  if (!host) return null

  const parsedPort = Number(process.env.REDIS_PORT ?? 6379)
  return {
    host,
    port: Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 6379,
    username: process.env.REDIS_USERNAME?.trim() || undefined,
    password: process.env.REDIS_PASSWORD || undefined,
    tls: /^(1|true|yes)$/i.test(process.env.REDIS_TLS?.trim() ?? ''),
  }
}

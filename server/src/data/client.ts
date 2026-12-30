import { RedisClient } from 'bun'
import { getRedisConfig, type RedisConfig } from '../config'

/** Build a Redis URL from config. Callers must not log the result (it may contain a password). */
export function redisUrlFromConfig(config: RedisConfig): string {
  if ('url' in config) return config.url

  const scheme = config.tls ? 'rediss' : 'redis'
  let auth = ''
  if (config.username) {
    auth = `${encodeURIComponent(config.username)}${config.password ? `:${encodeURIComponent(config.password)}` : ''}@`
  } else if (config.password) {
    auth = `:${encodeURIComponent(config.password)}@`
  }
  return `${scheme}://${auth}${config.host}:${config.port}`
}

/** Redis URL from env, or null when Redis is not configured. */
export function resolveRedisUrl(): string | null {
  const config = getRedisConfig()
  return config ? redisUrlFromConfig(config) : null
}

/** Verify Redis is reachable, then return a client that keeps reconnecting. */
export async function connectRedisClient(url: string): Promise<RedisClient> {
  // Probe without auto-reconnect so an unreachable server fails fast and the
  // caller can fall back to memory instead of waiting on retry backoff.
  const probe = new RedisClient(url, {
    connectionTimeout: 5_000,
    enableOfflineQueue: false,
    autoReconnect: false,
  })
  try {
    await probe.connect()
    await probe.ping()
  } finally {
    probe.close()
  }

  const client = new RedisClient(url, {
    connectionTimeout: 5_000,
    enableOfflineQueue: false,
    autoReconnect: true,
    maxRetries: 10,
  })
  try {
    await client.connect()
    await client.ping()
    return client
  } catch (error) {
    client.close()
    throw error
  }
}

/** Error text safe to log (strips credentials that may appear in URLs). */
export function redactCredentials(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(/([a-z]+:\/\/)[^@\s]*@/gi, '$1***@')
}

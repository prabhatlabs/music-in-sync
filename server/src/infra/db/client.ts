import postgres from 'postgres'

export interface PostgresClientOptions {
  maxConnections?: number
  idleTimeoutSeconds?: number
  connectTimeoutSeconds?: number
}

/**
 * Shared Postgres client factory (Neon). Prepared statements are disabled
 * because Neon's pooled endpoint runs in transaction mode, where they are
 * not supported.
 */
export function createPostgresClient(url: string, options: PostgresClientOptions = {}): postgres.Sql {
  return postgres(url, {
    max: options.maxConnections ?? 5,
    idle_timeout: options.idleTimeoutSeconds ?? 20,
    connect_timeout: options.connectTimeoutSeconds ?? 10,
    prepare: false,
  })
}

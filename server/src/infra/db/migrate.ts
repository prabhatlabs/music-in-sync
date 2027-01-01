import { getDatabaseUrl } from '../../config/env'
import { createPostgresClient } from './client'

const url = getDatabaseUrl()
if (!url) {
  console.error('[db:migrate] DB env is not set (expected a Postgres/Neon connection string).')
  process.exit(1)
}

const migration = await Bun.file(new URL('./migrations/0001_lyrics.sql', import.meta.url)).text()

const sql = createPostgresClient(url, { maxConnections: 1 })
try {
  await sql.unsafe(migration)
  console.log('[db:migrate] applied 0001_lyrics.sql')
} finally {
  await sql.end()
}

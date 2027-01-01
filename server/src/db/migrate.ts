import postgres from 'postgres'
import { getDatabaseUrl } from '../config'

const url = getDatabaseUrl()
if (!url) {
  console.error('[db:migrate] DB env is not set (expected a Postgres/Neon connection string).')
  process.exit(1)
}

const migration = await Bun.file(new URL('./migrations/0001_lyrics.sql', import.meta.url)).text()

const sql = postgres(url, { max: 1, prepare: false })
try {
  await sql.unsafe(migration)
  console.log('[db:migrate] applied 0001_lyrics.sql')
} finally {
  await sql.end()
}

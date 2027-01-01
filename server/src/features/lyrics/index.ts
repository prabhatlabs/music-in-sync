export { createLyricsService, LyricsService, type LyricsServiceLike } from './lyrics.service'
export { createLyricsRoutes } from './lyrics.routes'
export { LyricsUpstreamError } from './domain/errors'
export { MemoryLyricsStore, type MemoryLyricsStoreOptions } from './store/memory-lyrics.store'
export {
  PostgresLyricsStore,
  type PostgresLyricsStoreOptions,
} from './store/postgres-lyrics.store'
export type { LyricsStoreLike, StoredLookup } from './store/lyrics.store'

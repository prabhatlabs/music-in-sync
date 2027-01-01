import { Hono } from 'hono'
import type { StoreKind } from './features/rooms/store/room.store'

export function createHealthRoutes(store: StoreKind): Hono {
  const app = new Hono()
  app.get('/health', (c) => c.json({ ok: true, store }))
  return app
}

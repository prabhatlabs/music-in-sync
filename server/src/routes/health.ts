import { Hono } from 'hono'
import type { StoreKind } from '../data'

export function createHealthRoutes(store: StoreKind): Hono {
  const app = new Hono()
  app.get('/health', (c) => c.json({ ok: true, store }))
  return app
}

-- Migration 0012: Additive append-only Cart Activity Log table (`cart_events`)
-- STRICT SAFETY:
--   - Additive only (CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS).
--   - NEVER modifies, drops, resets, or deletes existing products, orders, billboards, users, analytics, or R2 objects.
--   - Append-only log: records are NEVER deleted when a user removes an item from cart.

CREATE TABLE IF NOT EXISTS cart_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL CHECK (event_type IN ('add_to_cart', 'remove_from_cart')),
  actor_type TEXT NOT NULL CHECK (actor_type IN ('google', 'guest')),
  user_id TEXT NULL,
  user_email TEXT NULL,
  anon_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  product_title TEXT NOT NULL,
  product_image TEXT NULL,
  quantity INTEGER DEFAULT 1,
  price_usd REAL NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cart_events_created_at ON cart_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cart_events_type_created ON cart_events(event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cart_events_actor_created ON cart_events(actor_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cart_events_product_id ON cart_events(product_id);

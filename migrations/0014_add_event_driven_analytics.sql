-- Migration 0014: Additive Event-Driven Analytics Schema
-- STRICT SAFETY:
--   - 100% additive only: CREATE TABLE IF NOT EXISTS / CREATE INDEX IF NOT EXISTS.
--   - NEVER alters, drops, resets, truncates, or modifies existing rows in
--     `store_events`, `cart_events`, `analytics_visits`, `orders`, `products`, or `product_reviews`.
--   - All calendar day (`day`) and hour (`hour_key`) buckets use Asia/Tbilisi (UTC+4).

-- 1. Daily aggregated KPIs (1 row per Asia/Tbilisi calendar day)
CREATE TABLE IF NOT EXISTS analytics_daily_summary (
  day TEXT PRIMARY KEY,
  page_views INTEGER NOT NULL DEFAULT 0,
  product_views INTEGER NOT NULL DEFAULT 0,
  cart_adds INTEGER NOT NULL DEFAULT 0,
  cart_removes INTEGER NOT NULL DEFAULT 0,
  checkouts_initiated INTEGER NOT NULL DEFAULT 0,
  orders_paid INTEGER NOT NULL DEFAULT 0,
  revenue_usd REAL NOT NULL DEFAULT 0,
  orders_abandoned INTEGER NOT NULL DEFAULT 0,
  unique_visitors INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- 2. Hourly aggregated KPIs (for single-day charts: Today, Yesterday, Custom 1-day)
CREATE TABLE IF NOT EXISTS analytics_hourly_summary (
  hour_key TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  page_views INTEGER NOT NULL DEFAULT 0,
  product_views INTEGER NOT NULL DEFAULT 0,
  cart_adds INTEGER NOT NULL DEFAULT 0,
  cart_removes INTEGER NOT NULL DEFAULT 0,
  orders_paid INTEGER NOT NULL DEFAULT 0,
  revenue_usd REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ahs_day ON analytics_hourly_summary(day);

-- 3. Per-product daily counters (eliminates scanning store_events / order_items for Top Products)
CREATE TABLE IF NOT EXISTS analytics_product_daily (
  day TEXT NOT NULL,
  product_id TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0,
  cart_adds INTEGER NOT NULL DEFAULT 0,
  cart_removes INTEGER NOT NULL DEFAULT 0,
  purchases INTEGER NOT NULL DEFAULT 0,
  revenue_usd REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (day, product_id)
);
CREATE INDEX IF NOT EXISTS idx_apd_day_score ON analytics_product_daily(day, purchases DESC, cart_adds DESC, views DESC);
CREATE INDEX IF NOT EXISTS idx_apd_product_day ON analytics_product_daily(product_id, day);

-- 4. Daily dimension breakdowns (dimension = 'country' | 'source')
CREATE TABLE IF NOT EXISTS analytics_daily_breakdowns (
  day TEXT NOT NULL,
  dimension TEXT NOT NULL CHECK (dimension IN ('country', 'source')),
  key TEXT NOT NULL,
  unique_visitors INTEGER NOT NULL DEFAULT 0,
  page_views INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (day, dimension, key)
);
CREATE INDEX IF NOT EXISTS idx_adb_day_dim ON analytics_daily_breakdowns(day, dimension);

-- 5. Active sessions table (O(1) PK upsert on events / throttled 60s heartbeat; fast live visitor count)
CREATE TABLE IF NOT EXISTS analytics_sessions (
  session_id TEXT PRIMARY KEY,
  anon_id TEXT NULL,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'Unknown',
  source TEXT NOT NULL DEFAULT 'Direct',
  device_type TEXT NOT NULL DEFAULT 'desktop',
  last_page_path TEXT NULL
);
CREATE INDEX IF NOT EXISTS idx_as_last_seen ON analytics_sessions(last_seen_at);

-- 6. Daily unique session registry (preserves EXACT COUNT(DISTINCT session_id) across any date range)
CREATE TABLE IF NOT EXISTS analytics_session_days (
  day TEXT NOT NULL,
  session_id TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'Unknown',
  source TEXT NOT NULL DEFAULT 'Direct',
  first_event_at TEXT NOT NULL,
  PRIMARY KEY (day, session_id)
);
CREATE INDEX IF NOT EXISTS idx_asd_day_country ON analytics_session_days(day, country);
CREATE INDEX IF NOT EXISTS idx_asd_day_source ON analytics_session_days(day, source);

-- 7. Idempotency guard preventing duplicate event processing on retries or double-clicks
CREATE TABLE IF NOT EXISTS analytics_event_dedup (
  event_id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_aed_created_at ON analytics_event_dedup(created_at);

-- 8. Precomputed product review summaries (eliminates scanning product_reviews on GET /api/products)
CREATE TABLE IF NOT EXISTS product_review_summaries (
  product_id TEXT PRIMARY KEY,
  review_count INTEGER NOT NULL DEFAULT 0,
  rating_sum INTEGER NOT NULL DEFAULT 0,
  avg_rating REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- 9. Additive indexes on existing historical tables (zero row modifications)
CREATE INDEX IF NOT EXISTS idx_analytics_visits_ts_ip ON analytics_visits(timestamp, ip_address);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS idx_cart_events_person_product ON cart_events(anon_id, product_id, created_at DESC);

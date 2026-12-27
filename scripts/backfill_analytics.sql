-- =============================================================================
-- ONE-TIME, IDEMPOTENT, READ-ONLY-SOURCE ANALYTICS BACKFILL (Phase 2)
-- =============================================================================
-- STRICT SAFETY:
--   - READS ONLY from: store_events, cart_events, orders, product_reviews.
--   - WRITES ONLY to the new additive tables created in Migration 0014:
--     analytics_daily_summary, analytics_hourly_summary, analytics_product_daily,
--     analytics_daily_breakdowns, analytics_sessions, analytics_session_days,
--     product_review_summaries.
--   - NEVER alters, updates, deletes, or drops any row in existing tables.
--   - Safe to re-run (uses INSERT ... ON CONFLICT DO UPDATE with absolute SET
--     values derived from historical data, never blind += increments).
--   - All day/hour buckets align to Asia/Tbilisi (UTC+4).
--
-- MANUAL EXECUTION ONLY (DO NOT RUN AUTOMATICALLY ON DEPLOY):
--   Staging / Local test:
--     npx wrangler d1 execute dbuystore-db --local --file=scripts/backfill_analytics.sql
--   Production (only after staging parity verification):
--     npx wrangler d1 execute dbuystore-db --remote --file=scripts/backfill_analytics.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Backfill `analytics_session_days` from historical `store_events`
--    (Excludes heartbeats, admin paths, and test events)
-- -----------------------------------------------------------------------------
INSERT OR IGNORE INTO analytics_session_days (day, session_id, country, source, first_event_at)
SELECT
  substr(datetime(created_at, '+4 hours'), 1, 10) AS day,
  CASE
    WHEN NULLIF(TRIM(COALESCE(session_id, '')), '') IS NOT NULL
      AND LOWER(TRIM(session_id)) != 'anonymous'
    THEN TRIM(session_id)
    ELSE 'anon_' || CAST(id AS TEXT)
  END AS sid,
  CASE
    WHEN UPPER(TRIM(COALESCE(country, ''))) IN ('', 'UNKNOWN', 'XX') THEN 'Unknown'
    ELSE UPPER(TRIM(country))
  END AS norm_country,
  CASE
    WHEN LOWER(COALESCE(referrer, '')) LIKE '%tiktok%' OR LOWER(COALESCE(referrer, '')) LIKE '%vm.tiktok.com%' OR LOWER(COALESCE(referrer, '')) LIKE '%ttclid%' THEN 'TikTok'
    WHEN LOWER(COALESCE(referrer, '')) LIKE '%youtube%' OR LOWER(COALESCE(referrer, '')) LIKE '%youtu.be%' THEN 'YouTube'
    WHEN LOWER(COALESCE(referrer, '')) LIKE '%google%' OR LOWER(COALESCE(referrer, '')) LIKE '%gclid%' THEN 'Google'
    WHEN LOWER(COALESCE(referrer, '')) LIKE '%facebook%' OR LOWER(COALESCE(referrer, '')) LIKE '%fbclid%' OR LOWER(TRIM(COALESCE(referrer, ''))) = 'fb' OR LOWER(COALESCE(referrer, '')) LIKE '%fb.com%' THEN 'Facebook'
    WHEN LOWER(COALESCE(referrer, '')) LIKE '%instagram%' OR LOWER(TRIM(COALESCE(referrer, ''))) = 'ig' THEN 'Instagram'
    ELSE 'Direct'
  END AS norm_source,
  MIN(created_at) AS first_event_at
FROM store_events
WHERE created_at IS NOT NULL
  AND datetime(created_at, '+4 hours') IS NOT NULL
  AND LOWER(TRIM(COALESCE(event_type, ''))) != 'heartbeat'
  AND LOWER(TRIM(COALESCE(referrer, ''))) != 'test'
  AND LOWER(COALESCE(page_path, '')) NOT LIKE '%/admin%'
  AND LOWER(COALESCE(page_path, '')) NOT LIKE '%/portal-sec%'
  AND LOWER(COALESCE(page_path, '')) NOT LIKE '%/lasha-admin%'
GROUP BY day, sid;

-- -----------------------------------------------------------------------------
-- 2. Backfill `analytics_sessions` (latest activity per session)
-- -----------------------------------------------------------------------------
INSERT INTO analytics_sessions (session_id, anon_id, first_seen_at, last_seen_at, country, source, device_type, last_page_path)
SELECT
  CASE
    WHEN NULLIF(TRIM(COALESCE(session_id, '')), '') IS NOT NULL
      AND LOWER(TRIM(session_id)) != 'anonymous'
    THEN TRIM(session_id)
    ELSE 'anon_' || CAST(id AS TEXT)
  END AS sid,
  NULL,
  MIN(created_at),
  MAX(created_at),
  COALESCE(NULLIF(UPPER(TRIM(MAX(country))), ''), 'Unknown'),
  CASE
    WHEN LOWER(COALESCE(MAX(referrer), '')) LIKE '%tiktok%' OR LOWER(COALESCE(MAX(referrer), '')) LIKE '%ttclid%' THEN 'TikTok'
    WHEN LOWER(COALESCE(MAX(referrer), '')) LIKE '%youtube%' OR LOWER(COALESCE(MAX(referrer), '')) LIKE '%youtu.be%' THEN 'YouTube'
    WHEN LOWER(COALESCE(MAX(referrer), '')) LIKE '%google%' OR LOWER(COALESCE(MAX(referrer), '')) LIKE '%gclid%' THEN 'Google'
    WHEN LOWER(COALESCE(MAX(referrer), '')) LIKE '%facebook%' OR LOWER(COALESCE(MAX(referrer), '')) LIKE '%fbclid%' THEN 'Facebook'
    WHEN LOWER(COALESCE(MAX(referrer), '')) LIKE '%instagram%' THEN 'Instagram'
    ELSE 'Direct'
  END,
  COALESCE(NULLIF(LOWER(TRIM(MAX(device_type))), ''), 'desktop'),
  MAX(page_path)
FROM store_events
WHERE created_at IS NOT NULL
  AND LOWER(TRIM(COALESCE(event_type, ''))) != 'heartbeat'
  AND LOWER(TRIM(COALESCE(referrer, ''))) != 'test'
  AND LOWER(COALESCE(page_path, '')) NOT LIKE '%/admin%'
  AND LOWER(COALESCE(page_path, '')) NOT LIKE '%/portal-sec%'
  AND LOWER(COALESCE(page_path, '')) NOT LIKE '%/lasha-admin%'
GROUP BY sid
ON CONFLICT(session_id) DO UPDATE SET
  last_seen_at = CASE WHEN excluded.last_seen_at > analytics_sessions.last_seen_at THEN excluded.last_seen_at ELSE analytics_sessions.last_seen_at END,
  first_seen_at = CASE WHEN excluded.first_seen_at < analytics_sessions.first_seen_at THEN excluded.first_seen_at ELSE analytics_sessions.first_seen_at END;

-- -----------------------------------------------------------------------------
-- 3. Backfill `analytics_daily_summary` from `store_events` (page/product views & checkouts)
-- -----------------------------------------------------------------------------
INSERT INTO analytics_daily_summary (
  day, page_views, product_views, checkouts_initiated, unique_visitors, updated_at
)
SELECT
  substr(datetime(created_at, '+4 hours'), 1, 10) AS day,
  COUNT(CASE WHEN LOWER(TRIM(COALESCE(event_type, ''))) IN ('page_view', '$pageview') THEN 1 END) AS page_views,
  COUNT(CASE WHEN LOWER(TRIM(COALESCE(event_type, ''))) IN ('page_view', '$pageview', 'product_view')
              AND (NULLIF(TRIM(COALESCE(item_id, '')), '') IS NOT NULL OR LOWER(COALESCE(page_path, '')) LIKE '/product/%')
             THEN 1 END) AS product_views,
  COUNT(CASE WHEN LOWER(TRIM(COALESCE(event_type, ''))) = 'begin_checkout' THEN 1 END) AS checkouts_initiated,
  0 AS unique_visitors,
  CURRENT_TIMESTAMP AS updated_at
FROM store_events
WHERE created_at IS NOT NULL
  AND datetime(created_at, '+4 hours') IS NOT NULL
  AND LOWER(TRIM(COALESCE(event_type, ''))) != 'heartbeat'
  AND LOWER(TRIM(COALESCE(referrer, ''))) != 'test'
  AND LOWER(COALESCE(page_path, '')) NOT LIKE '%/admin%'
  AND LOWER(COALESCE(page_path, '')) NOT LIKE '%/portal-sec%'
  AND LOWER(COALESCE(page_path, '')) NOT LIKE '%/lasha-admin%'
GROUP BY day
ON CONFLICT(day) DO UPDATE SET
  page_views = excluded.page_views,
  product_views = excluded.product_views,
  checkouts_initiated = excluded.checkouts_initiated,
  updated_at = CURRENT_TIMESTAMP;

-- Populate exact `unique_visitors` per day from `analytics_session_days`
INSERT INTO analytics_daily_summary (day, unique_visitors, updated_at)
SELECT day, COUNT(*), CURRENT_TIMESTAMP
FROM analytics_session_days
GROUP BY day
ON CONFLICT(day) DO UPDATE SET
  unique_visitors = excluded.unique_visitors,
  updated_at = CURRENT_TIMESTAMP;

-- Overlay `cart_adds` and `cart_removes` from append-only `cart_events` (canonical cart log)
INSERT INTO analytics_daily_summary (day, cart_adds, cart_removes, updated_at)
SELECT
  substr(datetime(created_at, '+4 hours'), 1, 10) AS day,
  COUNT(CASE WHEN event_type = 'add_to_cart' THEN 1 END) AS cart_adds,
  COUNT(CASE WHEN event_type = 'remove_from_cart' THEN 1 END) AS cart_removes,
  CURRENT_TIMESTAMP AS updated_at
FROM cart_events
WHERE created_at IS NOT NULL
  AND datetime(created_at, '+4 hours') IS NOT NULL
GROUP BY day
ON CONFLICT(day) DO UPDATE SET
  cart_adds = excluded.cart_adds,
  cart_removes = excluded.cart_removes,
  updated_at = CURRENT_TIMESTAMP;

-- Overlay paid/abandoned orders & revenue from `orders`
INSERT INTO analytics_daily_summary (day, orders_paid, revenue_usd, orders_abandoned, updated_at)
SELECT
  substr(datetime(created_at, '+4 hours'), 1, 10) AS day,
  COUNT(CASE WHEN LOWER(TRIM(COALESCE(status, ''))) IN ('paid', 'completed', 'processing', 'shipped', 'delivered', 'captured', 'confirmed', 'succeeded')
              AND COALESCE(CAST(total_amount AS REAL), 0) > 0 THEN 1 END) AS orders_paid,
  ROUND(SUM(CASE WHEN LOWER(TRIM(COALESCE(status, ''))) IN ('paid', 'completed', 'processing', 'shipped', 'delivered', 'captured', 'confirmed', 'succeeded')
                  AND COALESCE(CAST(total_amount AS REAL), 0) > 0
                 THEN COALESCE(CAST(total_amount AS REAL), 0) ELSE 0 END), 2) AS revenue_usd,
  COUNT(CASE WHEN LOWER(TRIM(COALESCE(status, ''))) IN ('abandoned', 'cancelled', 'canceled', 'failed', 'refunded') THEN 1 END) AS orders_abandoned,
  CURRENT_TIMESTAMP AS updated_at
FROM orders
WHERE created_at IS NOT NULL
  AND datetime(created_at, '+4 hours') IS NOT NULL
  AND UPPER(COALESCE(id, '')) NOT LIKE 'TEST-%'
  AND UPPER(COALESCE(id, '')) NOT LIKE 'TEST_%'
  AND LOWER(TRIM(COALESCE(status, ''))) != 'test'
GROUP BY day
ON CONFLICT(day) DO UPDATE SET
  orders_paid = excluded.orders_paid,
  revenue_usd = excluded.revenue_usd,
  orders_abandoned = excluded.orders_abandoned,
  updated_at = CURRENT_TIMESTAMP;

-- -----------------------------------------------------------------------------
-- 4. Backfill `analytics_hourly_summary` (Asia/Tbilisi UTC+4)
-- -----------------------------------------------------------------------------
INSERT INTO analytics_hourly_summary (hour_key, day, page_views, product_views, updated_at)
SELECT
  substr(datetime(created_at, '+4 hours'), 1, 10) || 'T' || substr(datetime(created_at, '+4 hours'), 12, 2) AS hour_key,
  substr(datetime(created_at, '+4 hours'), 1, 10) AS day,
  COUNT(CASE WHEN LOWER(TRIM(COALESCE(event_type, ''))) IN ('page_view', '$pageview') THEN 1 END),
  COUNT(CASE WHEN LOWER(TRIM(COALESCE(event_type, ''))) IN ('page_view', '$pageview', 'product_view')
              AND (NULLIF(TRIM(COALESCE(item_id, '')), '') IS NOT NULL OR LOWER(COALESCE(page_path, '')) LIKE '/product/%')
             THEN 1 END),
  CURRENT_TIMESTAMP
FROM store_events
WHERE created_at IS NOT NULL
  AND datetime(created_at, '+4 hours') IS NOT NULL
  AND LOWER(TRIM(COALESCE(event_type, ''))) IN ('page_view', '$pageview', 'product_view')
  AND LOWER(TRIM(COALESCE(referrer, ''))) != 'test'
  AND LOWER(COALESCE(page_path, '')) NOT LIKE '%/admin%'
  AND LOWER(COALESCE(page_path, '')) NOT LIKE '%/portal-sec%'
  AND LOWER(COALESCE(page_path, '')) NOT LIKE '%/lasha-admin%'
GROUP BY hour_key, day
ON CONFLICT(hour_key) DO UPDATE SET
  page_views = excluded.page_views,
  product_views = excluded.product_views,
  updated_at = CURRENT_TIMESTAMP;

INSERT INTO analytics_hourly_summary (hour_key, day, cart_adds, cart_removes, updated_at)
SELECT
  substr(datetime(created_at, '+4 hours'), 1, 10) || 'T' || substr(datetime(created_at, '+4 hours'), 12, 2) AS hour_key,
  substr(datetime(created_at, '+4 hours'), 1, 10) AS day,
  COUNT(CASE WHEN event_type = 'add_to_cart' THEN 1 END),
  COUNT(CASE WHEN event_type = 'remove_from_cart' THEN 1 END),
  CURRENT_TIMESTAMP
FROM cart_events
WHERE created_at IS NOT NULL
  AND datetime(created_at, '+4 hours') IS NOT NULL
GROUP BY hour_key, day
ON CONFLICT(hour_key) DO UPDATE SET
  cart_adds = excluded.cart_adds,
  cart_removes = excluded.cart_removes,
  updated_at = CURRENT_TIMESTAMP;

INSERT INTO analytics_hourly_summary (hour_key, day, orders_paid, revenue_usd, updated_at)
SELECT
  substr(datetime(created_at, '+4 hours'), 1, 10) || 'T' || substr(datetime(created_at, '+4 hours'), 12, 2) AS hour_key,
  substr(datetime(created_at, '+4 hours'), 1, 10) AS day,
  COUNT(*),
  ROUND(SUM(COALESCE(CAST(total_amount AS REAL), 0)), 2),
  CURRENT_TIMESTAMP
FROM orders
WHERE created_at IS NOT NULL
  AND datetime(created_at, '+4 hours') IS NOT NULL
  AND LOWER(TRIM(COALESCE(status, ''))) IN ('paid', 'completed', 'processing', 'shipped', 'delivered', 'captured', 'confirmed', 'succeeded')
  AND COALESCE(CAST(total_amount AS REAL), 0) > 0
  AND UPPER(COALESCE(id, '')) NOT LIKE 'TEST-%'
  AND UPPER(COALESCE(id, '')) NOT LIKE 'TEST_%'
GROUP BY hour_key, day
ON CONFLICT(hour_key) DO UPDATE SET
  orders_paid = excluded.orders_paid,
  revenue_usd = excluded.revenue_usd,
  updated_at = CURRENT_TIMESTAMP;

-- -----------------------------------------------------------------------------
-- 5. Backfill `analytics_product_daily` (views from store_events, carts from cart_events)
-- -----------------------------------------------------------------------------
INSERT INTO analytics_product_daily (day, product_id, views, updated_at)
SELECT
  day,
  raw_item_key AS product_id,
  COUNT(*) AS views,
  CURRENT_TIMESTAMP
FROM (
  SELECT
    substr(datetime(created_at, '+4 hours'), 1, 10) AS day,
    COALESCE(
      NULLIF(TRIM(COALESCE(item_id, '')), ''),
      CASE
        WHEN LOWER(COALESCE(page_path, '')) LIKE '/product/%' THEN
          TRIM(
            CASE
              WHEN instr(substr(page_path, 10), '?') > 0
                THEN substr(substr(page_path, 10), 1, instr(substr(page_path, 10), '?') - 1)
              ELSE substr(page_path, 10)
            END,
            '/'
          )
        ELSE ''
      END
    ) AS raw_item_key
  FROM store_events
  WHERE created_at IS NOT NULL
    AND datetime(created_at, '+4 hours') IS NOT NULL
    AND LOWER(TRIM(COALESCE(event_type, ''))) IN ('page_view', '$pageview', 'product_view')
    AND LOWER(TRIM(COALESCE(referrer, ''))) != 'test'
    AND LOWER(COALESCE(page_path, '')) NOT LIKE '%/admin%'
    AND LOWER(COALESCE(page_path, '')) NOT LIKE '%/portal-sec%'
    AND LOWER(COALESCE(page_path, '')) NOT LIKE '%/lasha-admin%'
)
WHERE day IS NOT NULL AND raw_item_key != ''
GROUP BY day, raw_item_key
ON CONFLICT(day, product_id) DO UPDATE SET
  views = excluded.views,
  updated_at = CURRENT_TIMESTAMP;

INSERT INTO analytics_product_daily (day, product_id, cart_adds, cart_removes, updated_at)
SELECT
  substr(datetime(created_at, '+4 hours'), 1, 10) AS day,
  TRIM(product_id) AS product_id,
  SUM(CASE WHEN event_type = 'add_to_cart' THEN MAX(1, COALESCE(quantity, 1)) ELSE 0 END) AS cart_adds,
  SUM(CASE WHEN event_type = 'remove_from_cart' THEN MAX(1, COALESCE(quantity, 1)) ELSE 0 END) AS cart_removes,
  CURRENT_TIMESTAMP
FROM cart_events
WHERE created_at IS NOT NULL
  AND datetime(created_at, '+4 hours') IS NOT NULL
  AND NULLIF(TRIM(COALESCE(product_id, '')), '') IS NOT NULL
GROUP BY day, TRIM(product_id)
ON CONFLICT(day, product_id) DO UPDATE SET
  cart_adds = excluded.cart_adds,
  cart_removes = excluded.cart_removes,
  updated_at = CURRENT_TIMESTAMP;

-- -----------------------------------------------------------------------------
-- 6. Backfill `analytics_daily_breakdowns` (exact unique visitors per day × country/source)
-- -----------------------------------------------------------------------------
INSERT INTO analytics_daily_breakdowns (day, dimension, key, unique_visitors, page_views, updated_at)
SELECT day, 'country', country, COUNT(*), COUNT(*), CURRENT_TIMESTAMP
FROM analytics_session_days
GROUP BY day, country
ON CONFLICT(day, dimension, key) DO UPDATE SET
  unique_visitors = excluded.unique_visitors,
  updated_at = CURRENT_TIMESTAMP;

INSERT INTO analytics_daily_breakdowns (day, dimension, key, unique_visitors, page_views, updated_at)
SELECT day, 'source', source, COUNT(*), COUNT(*), CURRENT_TIMESTAMP
FROM analytics_session_days
GROUP BY day, source
ON CONFLICT(day, dimension, key) DO UPDATE SET
  unique_visitors = excluded.unique_visitors,
  updated_at = CURRENT_TIMESTAMP;

-- -----------------------------------------------------------------------------
-- 7. Backfill `product_review_summaries` from `product_reviews`
-- -----------------------------------------------------------------------------
INSERT INTO product_review_summaries (product_id, review_count, rating_sum, avg_rating, updated_at)
SELECT
  TRIM(product_id) AS product_id,
  COUNT(*) AS review_count,
  SUM(MIN(5, MAX(1, COALESCE(CAST(rating AS INTEGER), 5)))) AS rating_sum,
  ROUND(AVG(MIN(5, MAX(1, COALESCE(CAST(rating AS REAL), 5)))), 1) AS avg_rating,
  CURRENT_TIMESTAMP
FROM product_reviews
WHERE NULLIF(TRIM(COALESCE(product_id, '')), '') IS NOT NULL
GROUP BY TRIM(product_id)
ON CONFLICT(product_id) DO UPDATE SET
  review_count = excluded.review_count,
  rating_sum = excluded.rating_sum,
  avg_rating = excluded.avg_rating,
  updated_at = CURRENT_TIMESTAMP;

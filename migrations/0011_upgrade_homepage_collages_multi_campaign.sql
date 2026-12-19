-- Migration 0011: Additive upgrade for homepage_collages to support multiple simultaneous campaigns & AI cover images.
-- STRICT SAFETY:
--   - Additive only (CREATE TABLE IF NOT EXISTS / ADD COLUMN).
--   - NEVER modifies, drops, resets, or deletes existing products, orders, billboards, users, analytics, or R2 objects.
--   - Note: Runtime helper `ensureHomepageCollagesTable()` in functions/_helpers/collagesDb.ts also checks
--     PRAGMA table_info(homepage_collages) and safely adds any missing columns on existing D1 tables.

CREATE TABLE IF NOT EXISTS homepage_collages (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft',
    display_order INTEGER NOT NULL DEFAULT 0,
    layout_type TEXT NOT NULL DEFAULT 'hero-pedestal',
    layout_style TEXT NOT NULL DEFAULT 'hero-pedestal',
    cover_image_url TEXT NOT NULL DEFAULT '',
    cover_aspect_ratio TEXT NOT NULL DEFAULT '16:9',
    cover_palette TEXT NOT NULL DEFAULT 'crimson-navy',
    headline TEXT NOT NULL DEFAULT '',
    hero_title TEXT NOT NULL DEFAULT '',
    subheadline TEXT NOT NULL DEFAULT '',
    hero_subtitle TEXT NOT NULL DEFAULT '',
    badge_text TEXT NOT NULL DEFAULT '',
    promo_badge TEXT NOT NULL DEFAULT '',
    promo_title TEXT NOT NULL DEFAULT '',
    promo_code TEXT NOT NULL DEFAULT 'DBUY10',
    cta_text TEXT NOT NULL DEFAULT 'Shop All Deals',
    spotlight_title TEXT NOT NULL DEFAULT '',
    cards_json TEXT NOT NULL DEFAULT '[]',
    selected_product_ids TEXT NOT NULL DEFAULT '[]',
    selected_product_ids_json TEXT NOT NULL DEFAULT '[]',
    theme_accent TEXT NOT NULL DEFAULT 'crimson',
    ends_at TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_homepage_collages_status_order ON homepage_collages(status, display_order, updated_at);

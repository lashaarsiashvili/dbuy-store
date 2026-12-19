-- Migration 0010: Add dedicated homepage_collages table
-- Strictly additive: CREATE TABLE IF NOT EXISTS only.
-- Never drops, deletes, resets, or alters existing products, orders, billboards, users, analytics, or R2 objects.

CREATE TABLE IF NOT EXISTS homepage_collages (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '',
    hero_title TEXT NOT NULL DEFAULT '',
    hero_subtitle TEXT NOT NULL DEFAULT '',
    promo_badge TEXT NOT NULL DEFAULT '',
    promo_title TEXT NOT NULL DEFAULT '',
    promo_code TEXT NOT NULL DEFAULT 'DBUY10',
    cta_text TEXT NOT NULL DEFAULT 'Shop All Deals',
    spotlight_title TEXT NOT NULL DEFAULT '',
    layout_style TEXT NOT NULL DEFAULT 'hero-pedestal',
    cards_json TEXT NOT NULL DEFAULT '[]',
    selected_product_ids_json TEXT NOT NULL DEFAULT '[]',
    theme_accent TEXT NOT NULL DEFAULT 'crimson',
    is_active INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_homepage_collages_active ON homepage_collages(is_active, updated_at);

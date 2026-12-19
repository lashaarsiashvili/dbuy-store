-- Migration 0009: Add dedicated supplier_vault_costs table keyed by product_id
-- Strictly additive: CREATE TABLE IF NOT EXISTS only.
-- Never drops, deletes, resets, or alters existing products, orders, billboards, users, analytics, or R2 objects.

CREATE TABLE IF NOT EXISTS supplier_vault_costs (
    product_id TEXT PRIMARY KEY,
    source_cost REAL,
    shipping_cost REAL,
    tax_percent REAL,
    source_platform TEXT DEFAULT '',
    source_url TEXT DEFAULT '',
    net_profit REAL,
    margin_percent REAL,
    updated_at TEXT DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_supplier_vault_costs_updated_at ON supplier_vault_costs(updated_at);

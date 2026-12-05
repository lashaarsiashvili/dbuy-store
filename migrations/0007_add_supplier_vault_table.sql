-- Migration 0007: Add dedicated supplier_vault table for D1 cloud persistence across Incognito sessions
-- Strictly additive: never alters or touches existing products, orders, billboards, or images.
CREATE TABLE IF NOT EXISTS supplier_vault (
    product_id TEXT PRIMARY KEY,
    source_url TEXT DEFAULT '',
    supplier_price REAL,
    tax_fee_override_percent REAL,
    extra_shipping_cost REAL,
    source_platform TEXT DEFAULT '',
    updated_at TEXT DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_supplier_vault_updated_at ON supplier_vault(updated_at);

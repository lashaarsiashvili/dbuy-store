// Safe additive D1 helper for homepage_collages
// STRICT SAFETY: Only touches the additive `homepage_collages` table.
// Never modifies, deletes, or alters `products`, `orders`, `billboards`, `users`, analytics, or R2.

import { getOrderCorsHeaders } from './ordersDb';

export type CollageLayoutStyle =
  | 'hero-pedestal'
  | 'diagonal-action'
  | 'split-bundle'
  | 'spotlight-grid';

export interface CollageCardLayout {
  productId: string;
  role: 'hero' | 'companion' | 'tile';
  cardTitle: string;
  cardSubtitle: string;
  badgeText: string;
  ctaText: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  zIndex: number;
}

export interface StoredCollage {
  id: string;
  title: string;
  heroTitle: string;
  heroSubtitle: string;
  promoBadge: string;
  promoTitle: string;
  promoCode: string;
  ctaText: string;
  spotlightTitle: string;
  layoutStyle: CollageLayoutStyle;
  cards: CollageCardLayout[];
  selectedProductIds: string[];
  themeAccent: string;
  isActive: boolean;
  is_active: boolean;
  createdAt: string;
  updatedAt: string;
}

export function getCollageHeaders(request: Request): Record<string, string> {
  return {
    ...getOrderCorsHeaders(request),
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  };
}

export function jsonCollageResponse(
  request: Request,
  payload: Record<string, unknown>,
  status = 200
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: getCollageHeaders(request),
  });
}

export function normalizeLayoutStyle(raw: unknown): CollageLayoutStyle {
  const value = String(raw || '').trim().toLowerCase();
  if (
    value === 'hero-pedestal' ||
    value.includes('pedestal') ||
    value.includes('podium')
  ) {
    return 'hero-pedestal';
  }
  if (
    value === 'diagonal-action' ||
    value.includes('diagonal') ||
    value.includes('action')
  ) {
    return 'diagonal-action';
  }
  if (
    value === 'split-bundle' ||
    value.includes('split') ||
    value.includes('bundle')
  ) {
    return 'split-bundle';
  }
  if (
    value === 'spotlight-grid' ||
    value.includes('spotlight') ||
    value.includes('grid') ||
    value.includes('5-column') ||
    value.includes('2x2') ||
    value.includes('3x2')
  ) {
    return 'spotlight-grid';
  }
  return 'hero-pedestal';
}

function clamp(num: number, min: number, max: number, fallback: number): number {
  const n = Number(num);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function cleanText(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  return trimmed.slice(0, maxLen) || fallback;
}

export function sanitizeCards(rawCards: unknown): CollageCardLayout[] {
  if (!Array.isArray(rawCards)) return [];
  return rawCards.slice(0, 6).map((item: any, idx: number) => {
    const rawRole = String(item?.role || '').toLowerCase();
    const role: 'hero' | 'companion' | 'tile' =
      rawRole === 'hero' || idx === 0
        ? 'hero'
        : rawRole === 'tile'
        ? 'tile'
        : 'companion';

    return {
      productId: cleanText(String(item?.productId ?? item?.product_id ?? ''), 120),
      role,
      cardTitle: cleanText(item?.cardTitle ?? item?.title, 80),
      cardSubtitle: cleanText(item?.cardSubtitle ?? item?.subtitle, 100),
      badgeText: cleanText(item?.badgeText ?? item?.badge, 36),
      ctaText: cleanText(item?.ctaText ?? item?.cta, 32, 'View Deal'),
      x: clamp(item?.x, 0, 100, idx === 0 ? 50 : 20 + idx * 14),
      y: clamp(item?.y, 0, 100, idx === 0 ? 52 : 42),
      scale: clamp(item?.scale, 0.55, 1.35, idx === 0 ? 1.08 : 0.86),
      rotation: clamp(item?.rotation, -14, 14, 0),
      zIndex: Math.round(clamp(item?.zIndex ?? item?.z_index, 1, 10, idx === 0 ? 6 : 3)),
    };
  });
}

export function sanitizeProductIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const id = String(item ?? '').trim();
    if (id && id.length <= 120 && !seen.has(id)) {
      seen.add(id);
      out.push(id);
      if (out.length >= 6) break;
    }
  }
  return out;
}

export function sanitizeCollagePayload(body: any): StoredCollage | null {
  if (!body || typeof body !== 'object') return null;
  const rawId = cleanText(String(body.id || `collage_${Date.now()}`), 120);
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120) || `collage_${Date.now()}`;
  const nowIso = new Date().toISOString();
  const isActive = Boolean(body.isActive ?? body.is_active ?? false);
  const selectedProductIds = sanitizeProductIds(
    body.selectedProductIds ?? body.selected_product_ids
  );
  const cards = sanitizeCards(body.cards);

  return {
    id: safeId,
    title: cleanText(body.title, 160, 'Curated Product Showcase'),
    heroTitle: cleanText(body.heroTitle ?? body.hero_title, 120, 'Curated Gear, Built to Perform'),
    heroSubtitle: cleanText(
      body.heroSubtitle ?? body.hero_subtitle,
      200,
      'Selected directly from our catalog with fast tracked global shipping.'
    ),
    promoBadge: cleanText(body.promoBadge ?? body.promo_badge, 48, 'Featured Selection'),
    promoTitle: cleanText(
      body.promoTitle ?? body.promo_title,
      140,
      'Save more when you shop the featured setup'
    ),
    promoCode: cleanText(body.promoCode ?? body.promo_code, 32, 'DBUY10').toUpperCase(),
    ctaText: cleanText(body.ctaText ?? body.cta_text, 40, 'Shop All Deals'),
    spotlightTitle: cleanText(
      body.spotlightTitle ?? body.spotlight_title,
      80,
      'Featured Lineup'
    ),
    layoutStyle: normalizeLayoutStyle(body.layoutStyle ?? body.layout_style),
    cards,
    selectedProductIds,
    themeAccent: cleanText(body.themeAccent ?? body.theme_accent, 32, 'crimson'),
    isActive,
    is_active: isActive,
    createdAt: cleanText(body.createdAt ?? body.created_at, 64, nowIso),
    updatedAt: nowIso,
  };
}

export async function ensureHomepageCollagesTable(db: any): Promise<void> {
  if (!db || typeof db.prepare !== 'function') return;
  await db.prepare(`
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
    )
  `).run();
}

export function mapCollageRow(row: any): StoredCollage {
  let cards: CollageCardLayout[] = [];
  let selectedProductIds: string[] = [];
  try {
    cards = sanitizeCards(JSON.parse(row.cards_json || '[]'));
  } catch {
    cards = [];
  }
  try {
    selectedProductIds = sanitizeProductIds(JSON.parse(row.selected_product_ids_json || '[]'));
  } catch {
    selectedProductIds = [];
  }
  const active = Number(row.is_active) === 1;

  return {
    id: String(row.id || ''),
    title: String(row.title || ''),
    heroTitle: String(row.hero_title || ''),
    heroSubtitle: String(row.hero_subtitle || ''),
    promoBadge: String(row.promo_badge || ''),
    promoTitle: String(row.promo_title || ''),
    promoCode: String(row.promo_code || 'DBUY10'),
    ctaText: String(row.cta_text || 'Shop All Deals'),
    spotlightTitle: String(row.spotlight_title || ''),
    layoutStyle: normalizeLayoutStyle(row.layout_style),
    cards,
    selectedProductIds,
    themeAccent: String(row.theme_accent || 'crimson'),
    isActive: active,
    is_active: active,
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

export async function listCollagesFromD1(db: any): Promise<StoredCollage[]> {
  await ensureHomepageCollagesTable(db);
  const res = await db
    .prepare(
      `SELECT * FROM homepage_collages
       ORDER BY is_active DESC, updated_at DESC, created_at DESC`
    )
    .all();
  const rows = Array.isArray(res?.results) ? res.results : [];
  return rows.map(mapCollageRow);
}

export async function parseRequestJsonSafely(
  request: Request
): Promise<{ ok: true; data: any } | { ok: false; error: string }> {
  let raw = '';
  try {
    raw = await request.text();
  } catch {
    return { ok: false, error: 'Could not read request body.' };
  }
  if (!raw.trim()) {
    return { ok: false, error: 'Request body is empty.' };
  }
  try {
    return { ok: true, data: JSON.parse(raw) };
  } catch {
    return { ok: false, error: 'Invalid JSON request body.' };
  }
}

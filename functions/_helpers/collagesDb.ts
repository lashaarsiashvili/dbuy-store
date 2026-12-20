// Safe additive D1 helper for multi-campaign homepage_collages
// STRICT SAFETY: Only touches the additive `homepage_collages` table.
// Never modifies, deletes, or alters `products`, `orders`, `billboards`, `users`, analytics, or existing R2 product media.

import { getOrderCorsHeaders } from './ordersDb';

export type CollageLayoutStyle =
  | 'vertical-category-card'
  | 'hero-pedestal'
  | 'diagonal-action'
  | 'split-bundle'
  | 'spotlight-grid'
  | 'lifestyle-bento'
  | 'before-after'
  | 'occasion-strip';

export type CampaignStatus = 'active' | 'draft' | 'paused';
export type CoverAspectRatio = '16:9' | '4:3' | '9:16';
export type CoverPaletteId =
  | 'crimson-navy'
  | 'frosted-ice'
  | 'midnight-luxury'
  | 'electric-slate';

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
  status: CampaignStatus;
  displayOrder: number;
  display_order: number;
  layoutType: CollageLayoutStyle;
  layout_type: CollageLayoutStyle;
  layoutStyle: CollageLayoutStyle;
  coverImageUrl: string;
  cover_image_url: string;
  coverAspectRatio: CoverAspectRatio;
  cover_aspect_ratio: CoverAspectRatio;
  coverPalette: CoverPaletteId;
  cover_palette: CoverPaletteId;
  headline: string;
  heroTitle: string;
  subheadline: string;
  heroSubtitle: string;
  badgeText: string;
  promoBadge: string;
  promoTitle: string;
  promoCode: string;
  ctaText: string;
  spotlightTitle: string;
  cards: CollageCardLayout[];
  selectedProductIds: string[];
  selected_product_ids: string[];
  themeAccent: string;
  endsAt: string;
  ends_at: string;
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
    value === 'vertical-category-card' ||
    value.includes('vertical') ||
    value.includes('category-card') ||
    value.includes('vcard')
  ) {
    return 'vertical-category-card';
  }
  if (
    value === 'lifestyle-bento' ||
    value.includes('bento') ||
    value.includes('lifestyle')
  ) {
    return 'lifestyle-bento';
  }
  if (
    value === 'before-after' ||
    value.includes('before') ||
    value.includes('after') ||
    value.includes('transformation')
  ) {
    return 'before-after';
  }
  if (
    value === 'occasion-strip' ||
    value.includes('occasion') ||
    value.includes('price-strip') ||
    value.includes('4-card') ||
    value.includes('strip')
  ) {
    return 'occasion-strip';
  }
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
  return 'vertical-category-card';
}

export function normalizeCampaignStatus(
  raw: unknown,
  legacyIsActive?: unknown
): CampaignStatus {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'active' || val === 'live' || val === 'published') return 'active';
  if (val === 'paused' || val === 'inactive') return 'paused';
  if (val === 'draft') return 'draft';
  if (legacyIsActive === true || legacyIsActive === 1 || legacyIsActive === '1') {
    return 'active';
  }
  return 'draft';
}

export function normalizeCoverAspectRatio(raw: unknown): CoverAspectRatio {
  const val = String(raw || '').trim();
  if (val === '4:3' || val === '9:16' || val === '16:9') return val;
  return '16:9';
}

export function normalizeCoverPalette(raw: unknown): CoverPaletteId {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'frosted-ice' || val.includes('ice') || val.includes('cyan') || val.includes('frost')) {
    return 'frosted-ice';
  }
  if (val === 'midnight-luxury' || val.includes('luxury') || val.includes('gold') || val.includes('midnight')) {
    return 'midnight-luxury';
  }
  if (val === 'electric-slate' || val.includes('electric') || val.includes('blue') || val.includes('slate')) {
    return 'electric-slate';
  }
  return 'crimson-navy';
}

export function sanitizeSafeCoverUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2_000_000) return '';
  if (/^javascript:/i.test(trimmed) || /^vbscript:/i.test(trimmed)) return '';
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? '' : trimmed;
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) return trimmed;
  return '';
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

export function sanitizeSafeId(raw: unknown, prefix = 'campaign'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 100);
  if (cleaned) return cleaned;
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function sanitizeCollagePayload(body: any): StoredCollage | null {
  if (!body || typeof body !== 'object') return null;
  const safeId = sanitizeSafeId(body.id, 'campaign');
  const nowIso = new Date().toISOString();
  const status = normalizeCampaignStatus(body.status, body.isActive ?? body.is_active);
  const isActive = status === 'active';
  const layoutStyle = normalizeLayoutStyle(
    body.layoutType ?? body.layout_type ?? body.layoutStyle ?? body.layout_style
  );
  const selectedProductIds = sanitizeProductIds(
    body.selectedProductIds ?? body.selected_product_ids
  );
  const cards = sanitizeCards(body.cards);
  const headline = cleanText(
    body.headline ?? body.heroTitle ?? body.hero_title,
    120,
    'Curated Gear, Built to Perform'
  );
  const subheadline = cleanText(
    body.subheadline ?? body.heroSubtitle ?? body.hero_subtitle,
    220,
    'Selected directly from our catalog with fast tracked global shipping.'
  );
  const badgeText = cleanText(
    body.badgeText ?? body.badge_text ?? body.promoBadge ?? body.promo_badge,
    48,
    'Featured Selection'
  );
  const coverImageUrl = sanitizeSafeCoverUrl(body.coverImageUrl ?? body.cover_image_url);
  const coverAspectRatio = normalizeCoverAspectRatio(
    body.coverAspectRatio ?? body.cover_aspect_ratio
  );
  const coverPalette = normalizeCoverPalette(
    body.coverPalette ?? body.cover_palette ?? body.themeAccent ?? body.theme_accent
  );
  const displayOrder = Math.max(
    0,
    Math.min(10000, Math.round(Number(body.displayOrder ?? body.display_order ?? 0) || 0))
  );
  const endsAtRaw = cleanText(body.endsAt ?? body.ends_at, 64, '');
  let endsAt = '';
  if (endsAtRaw) {
    const parsedTime = Date.parse(endsAtRaw);
    if (Number.isFinite(parsedTime)) {
      endsAt = new Date(parsedTime).toISOString();
    }
  }

  return {
    id: safeId,
    title: cleanText(body.title, 160, headline || 'Curated Product Showcase'),
    status,
    displayOrder,
    display_order: displayOrder,
    layoutType: layoutStyle,
    layout_type: layoutStyle,
    layoutStyle,
    coverImageUrl,
    cover_image_url: coverImageUrl,
    coverAspectRatio,
    cover_aspect_ratio: coverAspectRatio,
    coverPalette,
    cover_palette: coverPalette,
    headline,
    heroTitle: headline,
    subheadline,
    heroSubtitle: subheadline,
    badgeText,
    promoBadge: badgeText,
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
    cards,
    selectedProductIds,
    selected_product_ids: selectedProductIds,
    themeAccent: coverPalette,
    endsAt,
    ends_at: endsAt,
    isActive,
    is_active: isActive,
    createdAt: cleanText(body.createdAt ?? body.created_at, 64, nowIso),
    updatedAt: nowIso,
  };
}

const ADDITIVE_COLUMNS: { name: string; ddl: string }[] = [
  { name: 'status', ddl: "TEXT NOT NULL DEFAULT 'draft'" },
  { name: 'display_order', ddl: 'INTEGER NOT NULL DEFAULT 0' },
  { name: 'layout_type', ddl: "TEXT NOT NULL DEFAULT 'hero-pedestal'" },
  { name: 'cover_image_url', ddl: "TEXT NOT NULL DEFAULT ''" },
  { name: 'cover_aspect_ratio', ddl: "TEXT NOT NULL DEFAULT '16:9'" },
  { name: 'cover_palette', ddl: "TEXT NOT NULL DEFAULT 'crimson-navy'" },
  { name: 'headline', ddl: "TEXT NOT NULL DEFAULT ''" },
  { name: 'subheadline', ddl: "TEXT NOT NULL DEFAULT ''" },
  { name: 'badge_text', ddl: "TEXT NOT NULL DEFAULT ''" },
  { name: 'selected_product_ids', ddl: "TEXT NOT NULL DEFAULT '[]'" },
  { name: 'ends_at', ddl: "TEXT NOT NULL DEFAULT ''" },
];

export async function ensureHomepageCollagesTable(db: any): Promise<void> {
  if (!db || typeof db.prepare !== 'function') return;
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS homepage_collages (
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
        theme_accent TEXT NOT NULL DEFAULT 'crimson-navy',
        ends_at TEXT NOT NULL DEFAULT '',
        is_active INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL DEFAULT ''
      )`
    )
    .run();

  // Safely add any missing additive columns on an existing production homepage_collages table
  try {
    const info = await db.prepare('PRAGMA table_info(homepage_collages)').all();
    const existingCols = new Set(
      (Array.isArray(info?.results) ? info.results : []).map((col: any) =>
        String(col?.name || '').toLowerCase()
      )
    );
    for (const col of ADDITIVE_COLUMNS) {
      if (!existingCols.has(col.name.toLowerCase())) {
        await db
          .prepare(`ALTER TABLE homepage_collages ADD COLUMN ${col.name} ${col.ddl}`)
          .run();
      }
    }
    // One-time safe sync for legacy rows where status wasn't populated yet
    await db
      .prepare(
        `UPDATE homepage_collages
         SET status = 'active'
         WHERE (status IS NULL OR status = 'draft') AND is_active = 1`
      )
      .run();
  } catch (err) {
    console.warn('[COLLAGES-MIGRATE-SAFE]', err);
  }
}

export function mapCollageRow(row: any): StoredCollage {
  let cards: CollageCardLayout[] = [];
  let selectedProductIds: string[] = [];
  try {
    cards = sanitizeCards(JSON.parse(row.cards_json || '[]'));
  } catch {
    cards = [];
  }
  const rawIdsJson =
    row.selected_product_ids && String(row.selected_product_ids).trim() !== '[]'
      ? row.selected_product_ids
      : row.selected_product_ids_json || row.selected_product_ids || '[]';
  try {
    selectedProductIds = sanitizeProductIds(JSON.parse(rawIdsJson));
  } catch {
    selectedProductIds = [];
  }

  const status = normalizeCampaignStatus(row.status, row.is_active);
  const active = status === 'active';
  const layoutStyle = normalizeLayoutStyle(row.layout_type || row.layout_style);
  const headline = String(row.headline || row.hero_title || '').trim();
  const subheadline = String(row.subheadline || row.hero_subtitle || '').trim();
  const badgeText = String(row.badge_text || row.promo_badge || '').trim();
  const coverImageUrl = sanitizeSafeCoverUrl(row.cover_image_url);
  const coverAspectRatio = normalizeCoverAspectRatio(row.cover_aspect_ratio);
  const coverPalette = normalizeCoverPalette(row.cover_palette || row.theme_accent);
  const displayOrder = Number.isFinite(Number(row.display_order))
    ? Number(row.display_order)
    : 0;
  const endsAt = String(row.ends_at || '').trim();

  return {
    id: String(row.id || ''),
    title: String(row.title || headline || 'Untitled Campaign'),
    status,
    displayOrder,
    display_order: displayOrder,
    layoutType: layoutStyle,
    layout_type: layoutStyle,
    layoutStyle,
    coverImageUrl,
    cover_image_url: coverImageUrl,
    coverAspectRatio,
    cover_aspect_ratio: coverAspectRatio,
    coverPalette,
    cover_palette: coverPalette,
    headline,
    heroTitle: headline,
    subheadline,
    heroSubtitle: subheadline,
    badgeText,
    promoBadge: badgeText,
    promoTitle: String(row.promo_title || ''),
    promoCode: String(row.promo_code || 'DBUY10'),
    ctaText: String(row.cta_text || 'Shop All Deals'),
    spotlightTitle: String(row.spotlight_title || ''),
    cards,
    selectedProductIds,
    selected_product_ids: selectedProductIds,
    themeAccent: coverPalette,
    endsAt,
    ends_at: endsAt,
    isActive: active,
    is_active: active,
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

export async function listCollagesFromD1(
  db: any,
  opts?: { activeOnly?: boolean }
): Promise<StoredCollage[]> {
  await ensureHomepageCollagesTable(db);
  const sql = opts?.activeOnly
    ? `SELECT * FROM homepage_collages
       WHERE status = 'active' OR is_active = 1
       ORDER BY display_order ASC, updated_at DESC, created_at DESC`
    : `SELECT * FROM homepage_collages
       ORDER BY display_order ASC, updated_at DESC, created_at DESC`;
  const res = await db.prepare(sql).all();
  const rows = Array.isArray(res?.results) ? res.results : [];
  const mapped = rows.map(mapCollageRow);
  return opts?.activeOnly ? mapped.filter((c: StoredCollage) => c.status === 'active') : mapped;
}

export async function upsertCollageToD1(db: any, collage: StoredCollage): Promise<void> {
  await ensureHomepageCollagesTable(db);
  await db
    .prepare(
      `INSERT INTO homepage_collages (
        id, title, status, display_order, layout_type, layout_style,
        cover_image_url, cover_aspect_ratio, cover_palette,
        headline, hero_title, subheadline, hero_subtitle,
        badge_text, promo_badge, promo_title, promo_code,
        cta_text, spotlight_title, cards_json,
        selected_product_ids, selected_product_ids_json,
        theme_accent, ends_at, is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        status = excluded.status,
        display_order = excluded.display_order,
        layout_type = excluded.layout_type,
        layout_style = excluded.layout_style,
        cover_image_url = excluded.cover_image_url,
        cover_aspect_ratio = excluded.cover_aspect_ratio,
        cover_palette = excluded.cover_palette,
        headline = excluded.headline,
        hero_title = excluded.hero_title,
        subheadline = excluded.subheadline,
        hero_subtitle = excluded.hero_subtitle,
        badge_text = excluded.badge_text,
        promo_badge = excluded.promo_badge,
        promo_title = excluded.promo_title,
        promo_code = excluded.promo_code,
        cta_text = excluded.cta_text,
        spotlight_title = excluded.spotlight_title,
        cards_json = excluded.cards_json,
        selected_product_ids = excluded.selected_product_ids,
        selected_product_ids_json = excluded.selected_product_ids_json,
        theme_accent = excluded.theme_accent,
        ends_at = excluded.ends_at,
        is_active = excluded.is_active,
        updated_at = excluded.updated_at`
    )
    .bind(
      collage.id,
      collage.title,
      collage.status,
      collage.displayOrder,
      collage.layoutType,
      collage.layoutStyle,
      collage.coverImageUrl,
      collage.coverAspectRatio,
      collage.coverPalette,
      collage.headline,
      collage.heroTitle,
      collage.subheadline,
      collage.heroSubtitle,
      collage.badgeText,
      collage.promoBadge,
      collage.promoTitle,
      collage.promoCode,
      collage.ctaText,
      collage.spotlightTitle,
      JSON.stringify(collage.cards),
      JSON.stringify(collage.selectedProductIds),
      JSON.stringify(collage.selectedProductIds),
      collage.themeAccent,
      collage.endsAt,
      collage.isActive ? 1 : 0,
      collage.createdAt,
      collage.updatedAt
    )
    .run();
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

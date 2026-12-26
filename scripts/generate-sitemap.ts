import fs from 'fs';
import path from 'path';
import { initialProducts, isFakeStudioProduct } from '../src/data/initialProducts';
import { CATEGORIES_NAV_ITEMS, matchesCategory } from '../src/data/categoryNavigationData';
import { CANONICAL_ORIGIN, getCanonicalProductUrl } from '../src/utils/seo';

function isProductActive(p: any): boolean {
  if (!p || !p.id || isFakeStudioProduct(p)) return false;
  const status = String(p.status || '').toLowerCase().trim();
  if (status === 'draft' || status === 'inactive' || status === 'archived' || status === 'deleted' || status === 'hidden') {
    return false;
  }
  if (
    p.is_active === 0 ||
    p.is_active === false ||
    p.isActive === false ||
    p.is_published === 0 ||
    p.is_published === false ||
    p.published === 0 ||
    p.published === false
  ) {
    return false;
  }
  return true;
}

function toLastModDate(p: any): string | undefined {
  const raw = p.updated_at || p.updatedAt || p.publishedAt || p.created_at || p.createdAt;
  if (!raw) return undefined;
  const d = new Date(String(raw));
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toISOString().split('T')[0];
}

function escapeXml(unsafe: string): string {
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function generateSitemapXML(products: any[]): string {
  const urls: Array<{ loc: string; lastmod?: string; changefreq: string; priority: string }> = [
    { loc: `${CANONICAL_ORIGIN}/`, changefreq: 'daily', priority: '1.0' },
    { loc: `${CANONICAL_ORIGIN}/about`, changefreq: 'monthly', priority: '0.7' },
    { loc: `${CANONICAL_ORIGIN}/contact`, changefreq: 'monthly', priority: '0.7' },
    { loc: `${CANONICAL_ORIGIN}/guarantee`, changefreq: 'monthly', priority: '0.7' },
    { loc: `${CANONICAL_ORIGIN}/deliveries`, changefreq: 'weekly', priority: '0.7' },
    { loc: `${CANONICAL_ORIGIN}/shipping-policy`, changefreq: 'monthly', priority: '0.6' },
    { loc: `${CANONICAL_ORIGIN}/refund-policy`, changefreq: 'monthly', priority: '0.6' },
    { loc: `${CANONICAL_ORIGIN}/terms`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${CANONICAL_ORIGIN}/privacy-policy`, changefreq: 'monthly', priority: '0.5' },
  ];

  const activeProducts = Array.isArray(products) ? products.filter(isProductActive) : [];

  for (const cat of CATEGORIES_NAV_ITEMS) {
    if (!cat.slug || cat.id === 'all' || cat.slug === 'explore-all') continue;
    if (activeProducts.some((p) => matchesCategory(p, cat.id))) {
      urls.push({
        loc: `${CANONICAL_ORIGIN}/category/${encodeURIComponent(cat.slug)}`,
        changefreq: 'weekly',
        priority: '0.8',
      });
    }
  }

  for (const p of activeProducts) {
    const loc = getCanonicalProductUrl(p);
    if (!loc || loc === `${CANONICAL_ORIGIN}/` || loc.includes('?') || loc.includes('#')) continue;
    if (loc.includes('/b/') || loc.endsWith('/product/') || loc.endsWith('/product')) continue;
    const lastmod = toLastModDate(p);
    urls.push({
      loc,
      ...(lastmod ? { lastmod } : {}),
      changefreq: 'weekly',
      priority: '0.9',
    });
  }

  const seen = new Set<string>();
  const uniqueUrls = urls.filter((u) => {
    if (!u.loc.startsWith(CANONICAL_ORIGIN)) return false;
    if (u.loc.includes('?') || u.loc.includes('#')) return false;
    if (u.loc.includes('/b/') || u.loc.endsWith('/product/') || u.loc.endsWith('/product')) return false;
    if (seen.has(u.loc)) return false;
    seen.add(u.loc);
    return true;
  });

  const xmlItems = uniqueUrls
    .map(
      (item) => `  <url>
    <loc>${escapeXml(item.loc)}</loc>${item.lastmod ? `\n    <lastmod>${escapeXml(item.lastmod)}</lastmod>` : ''}
    <changefreq>${item.changefreq}</changefreq>
    <priority>${item.priority}</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${xmlItems}
</urlset>`;
}

function run() {
  console.log('[SITEMAP] Running static sitemap generator...');

  let products = [...initialProducts];
  const dbPath = path.join(process.cwd(), 'data', 'store_database.json');
  if (fs.existsSync(dbPath)) {
    try {
      const raw = fs.readFileSync(dbPath, 'utf-8');
      const db = JSON.parse(raw);
      if (db && Array.isArray(db.products)) {
        products = db.products;
        console.log(`[SITEMAP] Found ${products.length} products in local store_database.json`);
      }
    } catch {
      console.warn('[SITEMAP] Could not parse store_database.json, falling back to initialProducts.ts');
    }
  }

  const xmlContent = generateSitemapXML(products);

  const publicDir = path.join(process.cwd(), 'public');
  if (!fs.existsSync(publicDir)) {
    fs.mkdirSync(publicDir, { recursive: true });
  }
  const publicSitemapPath = path.join(publicDir, 'sitemap.xml');
  fs.writeFileSync(publicSitemapPath, xmlContent, 'utf-8');
  console.log(`[SITEMAP] Generated public/sitemap.xml successfully with ${products.length} products.`);

  const distDir = path.join(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    fs.writeFileSync(path.join(distDir, 'sitemap.xml'), xmlContent, 'utf-8');
    console.log('[SITEMAP] Copied sitemap.xml to dist/sitemap.xml.');
  }
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('generate-sitemap.ts')) {
  run();
}

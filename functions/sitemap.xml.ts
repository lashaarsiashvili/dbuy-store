/// <reference types="@cloudflare/workers-types" />

import { initialProducts, isFakeStudioProduct } from '../src/data/initialProducts';
import { CATEGORIES_NAV_ITEMS, matchesCategory } from '../src/data/categoryNavigationData';
import { CANONICAL_ORIGIN, getCanonicalProductUrl } from '../src/utils/seo';

interface Env {
  DB?: D1Database;
}

interface SitemapEntry {
  loc: string;
  lastmod?: string;
  changefreq: string;
  priority: string;
}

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

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const { env } = context;

  try {
    const urls: SitemapEntry[] = [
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

    let dbProducts: any[] = [];

    // Strict READ-ONLY query on Cloudflare D1
    if (env && env.DB && typeof env.DB.prepare === 'function') {
      try {
        const { results } = await env.DB.prepare('SELECT * FROM products').all();
        if (Array.isArray(results) && results.length > 0) {
          dbProducts = results;
        }
      } catch (err) {
        console.warn('[Sitemap Function] D1 products query warning:', err);
      }

      if (dbProducts.length === 0) {
        try {
          const kvRow: any = await env.DB.prepare("SELECT value FROM store_kv WHERE key = 'products' LIMIT 1").first();
          if (kvRow?.value) {
            const parsed = JSON.parse(kvRow.value);
            if (Array.isArray(parsed) && parsed.length > 0) {
              dbProducts = parsed;
            }
          }
        } catch (err) {
          console.warn('[Sitemap Function] store_kv query warning:', err);
        }
      }
    }

    const rawCatalog = dbProducts.length > 0 ? dbProducts : initialProducts;
    const activeProducts = rawCatalog.filter(isProductActive);

    // Include active category pages that match at least one active product
    for (const cat of CATEGORIES_NAV_ITEMS) {
      if (!cat.slug || cat.id === 'all' || cat.slug === 'explore-all') continue;
      const hasMatches = activeProducts.some((p) => matchesCategory(p, cat.id));
      if (hasMatches) {
        urls.push({
          loc: `${CANONICAL_ORIGIN}/category/${encodeURIComponent(cat.slug)}`,
          changefreq: 'weekly',
          priority: '0.8',
        });
      }
    }

    // Include active products using exact canonical product URLs
    for (const product of activeProducts) {
      const loc = getCanonicalProductUrl(product);
      if (!loc || loc === `${CANONICAL_ORIGIN}/` || loc.includes('?') || loc.includes('#')) continue;
      if (loc.includes('/b/') || loc.endsWith('/product/') || loc.endsWith('/product')) continue;
      const lastmod = toLastModDate(product);
      urls.push({
        loc,
        ...(lastmod ? { lastmod } : {}),
        changefreq: 'weekly',
        priority: '0.9',
      });
    }

    // Deduplicate and strictly validate canonical URLs
    const seen = new Set<string>();
    const uniqueUrls = urls.filter((entry) => {
      if (!entry.loc.startsWith(CANONICAL_ORIGIN)) return false;
      if (entry.loc.includes('?') || entry.loc.includes('#')) return false;
      if (entry.loc.includes('/b/') || entry.loc.endsWith('/product/') || entry.loc.endsWith('/product')) return false;
      if (seen.has(entry.loc)) return false;
      seen.add(entry.loc);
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

    const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${xmlItems}
</urlset>`;

    return new Response(sitemap.trim(), {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=300, s-maxage=300',
      },
    });
  } catch (error: any) {
    console.error('[Sitemap Function] Error generating dynamic sitemap:', error);
    return new Response(
      '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>',
      {
        status: 500,
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
        },
      }
    );
  }
};

function escapeXml(unsafe: string): string {
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

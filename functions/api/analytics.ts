import { countActiveSessions } from '../_helpers/analyticsAggregator';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Content-Type': 'application/json',
};

const NO_CACHE_HEADERS = {
  ...CORS_HEADERS,
  'Cache-Control': 'private, no-store, no-cache, must-revalidate, max-age=0',
  'Pragma': 'no-cache',
  'Expires': '0',
  'Vary': 'Authorization, Cookie, Origin',
};

export async function onRequestOptions() {
  return new Response(null, { headers: CORS_HEADERS });
}

export async function onRequestGet(context: any) {
  try {
    const db = context.env?.DB;
    const url = new URL(context.request.url);
    const mode = (url.searchParams.get('mode') || '').trim().toLowerCase();

    if (db) {
      // Fast path for the 20-second active visitor poller:
      // Single indexed count on `analytics_sessions.last_seen_at` (ZERO writes, ZERO historical scans).
      let activeVisitors = await countActiveSessions(db);
      if (activeVisitors === null) {
        // Safe fallback if Migration 0014 has not been applied yet.
        // Normalize timestamps with datetime() because ISO 'YYYY-MM-DDTHH:MM:SS.sssZ'
        // compares lexicographically greater than SQLite 'YYYY-MM-DD HH:MM:SS' for the entire day.
        const indexFloorDay = new Date(Date.now() - 5 * 60_000 - 86_400_000)
          .toISOString()
          .slice(0, 10);
        const activeVisitorsRes = await db
          .prepare(
            `SELECT COUNT(DISTINCT ip_address) AS count
             FROM analytics_visits
             WHERE timestamp >= ?
               AND datetime(timestamp) >= datetime('now', '-5 minutes')
               AND datetime(timestamp) <= datetime('now', '+1 minute')
               AND NULLIF(TRIM(COALESCE(ip_address, '')), '') IS NOT NULL`
          )
          .bind(indexFloorDay)
          .first()
          .catch(() => null);
        activeVisitors = Number(activeVisitorsRes?.count) || 0;
        if (activeVisitors === 0) {
          const recentEventsRes = await db
            .prepare(
              `SELECT COUNT(DISTINCT session_id) AS count
               FROM store_events
               WHERE created_at >= ?
                 AND datetime(created_at) >= datetime('now', '-5 minutes')
                 AND datetime(created_at) <= datetime('now', '+1 minute')
                 AND LOWER(TRIM(COALESCE(event_type, ''))) != 'heartbeat'
                 AND NULLIF(TRIM(COALESCE(session_id, '')), '') IS NOT NULL
                 AND LOWER(TRIM(session_id)) != 'anonymous'
                 AND LOWER(TRIM(session_id)) NOT LIKE 'anon_%'
                 AND LOWER(TRIM(COALESCE(referrer, ''))) != 'test'
                 AND COALESCE(LOWER(page_path), '') NOT LIKE '%/admin%'
                 AND COALESCE(LOWER(page_path), '') NOT LIKE '%/portal-sec%'
                 AND COALESCE(LOWER(page_path), '') NOT LIKE '%/lasha-admin%'`
            )
            .bind(indexFloorDay)
            .first()
            .catch(() => null);
          activeVisitors = Number(recentEventsRes?.count) || 0;
        }
      }

      if (mode === 'live') {
        return new Response(
          JSON.stringify({
            success: true,
            activeVisitors,
            liveNow: activeVisitors,
          }),
          { headers: NO_CACHE_HEADERS }
        );
      }

      // Full summary mode reads ONLY precomputed summary tables and `products.views` directly
      // (eliminates full-table scans of `analytics_visits` and `store_events`).
      let totalPageViews = 0;
      let uniqueVisitors = 0;
      const summaryRow: any = await db
        .prepare(
          'SELECT COALESCE(SUM(page_views), 0) AS total_views FROM analytics_daily_summary'
        )
        .first()
        .catch(() => null);

      if (summaryRow && summaryRow.total_views !== undefined) {
        totalPageViews = Number(summaryRow.total_views) || 0;
        const uniqRow: any = await db
          .prepare('SELECT COUNT(DISTINCT session_id) AS cnt FROM analytics_session_days')
          .first()
          .catch(() => null);
        uniqueVisitors = Number(uniqRow?.cnt) || 0;
      } else {
        const totalViewsRes = await db.prepare('SELECT COUNT(*) as count FROM analytics_visits').first().catch(() => null);
        totalPageViews = Number(totalViewsRes?.count) || 0;
        const uniqueVisitorsRes = await db.prepare('SELECT COUNT(DISTINCT ip_address) as count FROM analytics_visits').first().catch(() => null);
        uniqueVisitors = Number(uniqueVisitorsRes?.count) || 0;
      }

      // Read direct maintained `products.views` counts (no `store_events` GROUP BY scan)
      const productViewsMap: Record<string, number> = {};
      const productsRes = await db
        .prepare('SELECT id, name, name_ka, category, price, COALESCE(views, view_count, 0) as views, image, images FROM products')
        .all()
        .catch(() => ({ results: [] }));

      const allProductsWithViews = (productsRes?.results || []).map((row: any) => {
        const id = String(row.id);
        const totalViews = Number(row.views) || 0;
        if (totalViews > 0) {
          productViewsMap[id] = totalViews;
        }
        return {
          id,
          name: row.name || row.title || 'Product',
          name_ka: row.name_ka || row.title_ka || '',
          title: row.name || row.title || 'Product',
          titleKa: row.name_ka || row.title_ka || '',
          category: row.category || 'tech',
          price: Number(row.price) || 0,
          views: totalViews,
          image: row.image || '',
        };
      });

      allProductsWithViews.sort((a: any, b: any) => b.views - a.views);
      const topProducts = allProductsWithViews.slice(0, 50);

      return new Response(
        JSON.stringify({
          success: true,
          totalPageViews,
          uniqueVisitors,
          activeVisitors,
          liveNow: activeVisitors,
          topProducts,
          product_views: productViewsMap,
        }),
        { headers: NO_CACHE_HEADERS }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        totalPageViews: 0,
        uniqueVisitors: 0,
        activeVisitors: 0,
        liveNow: 0,
        topProducts: [],
        product_views: {},
      }),
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err: any) {
    console.error('Error in GET /api/analytics:', err);
    return new Response(
      JSON.stringify({
        success: false,
        error: err?.message || 'Analytics query failed',
        totalPageViews: 0,
        uniqueVisitors: 0,
        activeVisitors: 0,
        liveNow: 0,
        topProducts: [],
        product_views: {},
      }),
      { headers: NO_CACHE_HEADERS }
    );
  }
}

import {
  recordStoreEventDriven,
  upsertHeartbeatSession,
  normalizeIsoUtc,
} from '../_helpers/analyticsAggregator';

interface Env {
  DB: any;
}

const BOT_UA_REGEX = /bot|crawler|spider|headless|curl|wget|python|scrapy|uptime|pingdom|lighthouse/i;

function isInternalOrBot(pagePath: string, userAgent: string, payload: any): { skip: boolean; isTest: boolean } {
  const isTest =
    payload?.is_test === true ||
    payload?.is_test === 'true' ||
    payload?.is_test === 1 ||
    String(payload?.environment || '').toLowerCase() === 'test';
  const pathLower = String(pagePath || '').toLowerCase();
  const isAdminPath =
    pathLower.includes('/admin') ||
    pathLower.includes('/portal-sec') ||
    pathLower.includes('/lasha-admin');
  const isBot = BOT_UA_REGEX.test(userAgent);
  return { skip: isTest || isAdminPath || isBot, isTest };
}

export const onRequestOptions = async () => {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
};

let eventIndexesEnsured = false;

function toSqlUtcEvent(ms: number): string {
  return new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  try {
    const url = new URL(context.request.url);
    const dateParam = url.searchParams.get('date');
    const daysParam = Math.min(90, Math.max(1, parseInt(url.searchParams.get('days') || '7', 10) || 7));
    const bypassCache = url.searchParams.get('refresh') === 'true' || url.searchParams.get('nocache') === '1';

    let startSql: string;
    let endSql: string;
    const cleanDate = dateParam ? dateParam.trim().slice(0, 10) : null;
    if (cleanDate && /^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      const dayStart = Date.parse(`${cleanDate}T00:00:00.000Z`);
      startSql = toSqlUtcEvent(dayStart);
      endSql = toSqlUtcEvent(dayStart + 86400000);
    } else {
      const nowMs = Date.now();
      startSql = toSqlUtcEvent(nowMs - daysParam * 86400000);
      endSql = toSqlUtcEvent(nowMs + 86400000);
    }

    const baseFilter = `created_at >= ? AND created_at < ?`;

    const cleanFilter = `${baseFilter}
      AND COALESCE(LOWER(page_path), '') NOT LIKE '%/admin%'
      AND COALESCE(LOWER(page_path), '') NOT LIKE '%/portal-sec%'
      AND COALESCE(LOWER(page_path), '') NOT LIKE '%/lasha-admin%'
      AND COALESCE(LOWER(referrer), '') != 'test'`;

    const statsQuery = `
      SELECT 
        COUNT(CASE WHEN event_type IN ('page_view', '$pageview') THEN 1 END) AS productPageViews,
        COUNT(DISTINCT session_id) AS activeVisitors,
        COUNT(CASE WHEN event_type = 'add_to_cart' THEN 1 END) AS addToCartClicks
      FROM store_events
      WHERE ${cleanFilter};
    `;

    const topProductsQuery = `
      SELECT item_id, COUNT(*) as views 
      FROM store_events 
      WHERE event_type IN ('page_view', '$pageview') AND item_id IS NOT NULL AND ${cleanFilter}
      GROUP BY item_id 
      ORDER BY views DESC 
      LIMIT 5;
    `;

    const topSourcesQuery = `
      SELECT
        CASE
          WHEN LOWER(COALESCE(referrer, '')) LIKE '%tiktok%' OR LOWER(COALESCE(referrer, '')) LIKE '%vm.tiktok.com%' OR LOWER(COALESCE(referrer, '')) LIKE '%ttclid%' THEN 'TikTok'
          WHEN LOWER(COALESCE(referrer, '')) LIKE '%youtube%' OR LOWER(COALESCE(referrer, '')) LIKE '%youtu.be%' THEN 'YouTube'
          WHEN LOWER(COALESCE(referrer, '')) LIKE '%google%' OR LOWER(COALESCE(referrer, '')) LIKE '%gclid%' THEN 'Google'
          WHEN LOWER(COALESCE(referrer, '')) LIKE '%facebook%' OR LOWER(COALESCE(referrer, '')) LIKE '%fbclid%' OR LOWER(TRIM(COALESCE(referrer, ''))) = 'fb' OR LOWER(COALESCE(referrer, '')) LIKE '%fb.com%' OR LOWER(COALESCE(referrer, '')) LIKE '%l.facebook.com%' OR LOWER(COALESCE(referrer, '')) LIKE '%m.facebook.com%' THEN 'Facebook'
          WHEN LOWER(COALESCE(referrer, '')) LIKE '%instagram%' OR LOWER(TRIM(COALESCE(referrer, ''))) = 'ig' OR LOWER(COALESCE(referrer, '')) LIKE '%l.instagram.com%' THEN 'Instagram'
          ELSE 'Direct'
        END as source,
        COUNT(DISTINCT session_id) as visitors 
      FROM store_events 
      WHERE ${cleanFilter}
      GROUP BY source 
      ORDER BY visitors DESC 
      LIMIT 10;
    `;

    const topCountriesQuery = `
      SELECT COALESCE(NULLIF(TRIM(country), ''), 'Unknown') as country, COUNT(DISTINCT session_id) as visitors
      FROM store_events
      WHERE ${cleanFilter}
      GROUP BY country
      ORDER BY visitors DESC
      LIMIT 5;
    `;

    const paidOrdersQuery = `
      SELECT COUNT(*) as completedPurchases
      FROM orders
      WHERE ${baseFilter}
        AND LOWER(TRIM(COALESCE(status, ''))) IN ('paid', 'completed', 'processing', 'shipped', 'delivered')
        AND COALESCE(total_amount, 0) > 0;
    `;

    let statsRes: any = null;
    let ordersRes: any = null;
    let productsRes: any = { results: [] };
    let sourcesRes: any = { results: [] };
    let countriesRes: any = { results: [] };

    if (context.env?.DB) {
      const [sRes, oRes, pRes, srcRes, cRes] = await Promise.all([
        context.env.DB.prepare(statsQuery).bind(startSql, endSql).first().catch(() => null),
        context.env.DB.prepare(paidOrdersQuery).bind(startSql, endSql).first().catch(() => null),
        context.env.DB.prepare(topProductsQuery).bind(startSql, endSql).all().catch(() => ({ results: [] })),
        context.env.DB.prepare(topSourcesQuery).bind(startSql, endSql).all().catch(() => ({ results: [] })),
        context.env.DB.prepare(topCountriesQuery).bind(startSql, endSql).all().catch(() => ({ results: [] })),
      ]);

      statsRes = sRes;
      ordersRes = oRes;
      productsRes = pRes || { results: [] };
      sourcesRes = srcRes || { results: [] };
      countriesRes = cRes || { results: [] };
    }

    const carts = Number(statsRes?.addToCartClicks) || 0;
    const purchases = Number(ordersRes?.completedPurchases) || 0;

    return new Response(
      JSON.stringify({
        activeVisitors: Number(statsRes?.activeVisitors) || 0,
        productPageViews: Number(statsRes?.productPageViews) || 0,
        addToCartClicks: carts,
        completedPurchases: purchases,
        cartAbandonmentRate: carts > 0 ? Math.max(0, Math.round(((carts - purchases) / carts) * 100)) : 0,
        topProducts: productsRes.results || [],
        topSources: sourcesRes.results || [],
        topCountries: countriesRes.results || [],
        lastUpdated: new Date().toLocaleTimeString(),
      }),
      {
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': bypassCache ? 'no-store' : 'private, max-age=60',
        },
      }
    );
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
    });
  }
};

export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    const data = await context.request
      .json<{
        event_id?: string;
        event_type?: string;
        type?: string;
        page_path?: string;
        session_id?: string;
        anon_id?: string;
        item_id?: string;
        productId?: string;
        referrer?: string;
        path?: string;
        is_test?: boolean | string | number;
        environment?: string;
      }>()
      .catch(() => ({} as any));

    const userAgent = context.request.headers.get('user-agent') || '';
    const pagePath = data.page_path || data.path || '/';
    const { skip, isTest } = isInternalOrBot(pagePath, userAgent, data);

    const eventType = String(data.event_type || 'page_view').trim();
    const isHeartbeat = eventType === 'heartbeat' || data.type === 'heartbeat';
    if (skip) {
      return new Response(
        JSON.stringify({ success: true, filtered: isTest ? 'test_event' : 'internal_or_bot' }),
        {
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
          },
        }
      );
    }

    const isMobile = /mobile/i.test(userAgent) ? 'mobile' : 'desktop';
    const country = context.request.headers.get('cf-ipcountry') || 'Unknown';
    const nowIso = normalizeIsoUtc();

    const clientRef = String(data.referrer || '').trim();
    const lowerClient = clientRef.toLowerCase();
    const pathLower = String(pagePath || '').toLowerCase();
    const headerLower = String(context.request.headers.get('referer') || '').toLowerCase();

    let resolvedReferrer = 'Direct';
    if (lowerClient === 'tiktok' || lowerClient.includes('tiktok') || lowerClient.includes('vm.tiktok.com') || lowerClient.includes('ttclid') ||
        pathLower.includes('utm_source=tiktok') || pathLower.includes('ttclid=') ||
        headerLower.includes('tiktok.com') || headerLower.includes('vm.tiktok.com')) {
      resolvedReferrer = 'TikTok';
    } else if (lowerClient === 'youtube' || lowerClient.includes('youtube') || lowerClient.includes('youtu.be') ||
               pathLower.includes('utm_source=youtube') || pathLower.includes('utm_source=yt') ||
               headerLower.includes('youtube.com') || headerLower.includes('youtu.be')) {
      resolvedReferrer = 'YouTube';
    } else if (lowerClient === 'facebook' || lowerClient.includes('facebook') || lowerClient.includes('fb.com') || lowerClient === 'fb' || lowerClient.includes('l.facebook.com') || lowerClient.includes('m.facebook.com') ||
               pathLower.includes('utm_source=facebook') || pathLower.includes('utm_source=fb') || pathLower.includes('fbclid=') ||
               headerLower.includes('facebook.com') || headerLower.includes('fb.com') || headerLower.includes('m.facebook.com') || headerLower.includes('l.facebook.com')) {
      resolvedReferrer = 'Facebook';
    } else if (lowerClient === 'instagram' || lowerClient.includes('instagram') || lowerClient === 'ig' || lowerClient.includes('l.instagram.com') ||
               pathLower.includes('utm_source=instagram') || pathLower.includes('utm_source=ig') ||
               headerLower.includes('instagram.com') || headerLower.includes('l.instagram.com')) {
      resolvedReferrer = 'Instagram';
    } else if (lowerClient === 'google' || lowerClient.includes('google.') || lowerClient.includes('gclid') ||
               pathLower.includes('utm_source=google') || pathLower.includes('gclid=') ||
               headerLower.includes('google.')) {
      resolvedReferrer = 'Google';
    } else if (clientRef && lowerClient !== 'direct') {
      resolvedReferrer = clientRef;
    }

    if (isHeartbeat) {
      let updated = false;
      if (context.env?.DB) {
        const res = await upsertHeartbeatSession(context.env.DB, {
          sessionId: data.session_id || data.anon_id || '',
          anonId: data.anon_id || null,
          country,
          source: resolvedReferrer,
          deviceType: isMobile,
          pagePath,
          nowIso,
        });
        updated = res.updated;
      }
      return new Response(JSON.stringify({ success: true, heartbeat: true, updated }), {
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        },
      });
    }

    if (context.env?.DB) {
      const result = await recordStoreEventDriven(context.env.DB, {
        eventId: data.event_id || null,
        eventType,
        sessionId: data.session_id || data.anon_id || 'anonymous',
        anonId: data.anon_id || null,
        pagePath,
        itemId: data.item_id || data.productId || null,
        referrer: resolvedReferrer,
        country,
        deviceType: isMobile,
        createdAtIso: nowIso,
      });
      return new Response(
        JSON.stringify({ success: true, deduplicated: result.deduplicated, event_id: result.eventId }),
        {
          headers: {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
          },
        }
      );
    }

    return new Response(JSON.stringify({ success: true }), {
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      },
    });
  }
};

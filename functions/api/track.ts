const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Content-Type': 'application/json',
};

interface Env {
  DB: D1Database;
}

const BOT_UA_REGEX = /bot|crawler|spider|headless|curl|wget|python|scrapy|uptime|pingdom|lighthouse/i;

export async function onRequestOptions() {
  return new Response(null, { headers: CORS_HEADERS });
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    const db = context.env?.DB;
    const data = await context.request
      .json<{
        event_type?: string;
        type?: string;
        page_path?: string;
        item_id?: string;
        referrer?: string;
        session_id?: string;
        path?: string;
        productId?: string;
        is_test?: boolean | string | number;
        environment?: string;
      }>()
      .catch(() => ({} as any));

    const userAgent = context.request.headers.get('user-agent') || '';
    const pagePath = data.page_path || data.path || '/';
    const pathLower = String(pagePath).toLowerCase();

    const isTest =
      data?.is_test === true ||
      data?.is_test === 'true' ||
      data?.is_test === 1 ||
      String(data?.environment || '').toLowerCase() === 'test';
    const isAdminPath =
      pathLower.includes('/admin') ||
      pathLower.includes('/portal-sec') ||
      pathLower.includes('/lasha-admin');
    const isBot = BOT_UA_REGEX.test(userAgent);
    const isHeartbeat = data?.type === 'heartbeat' || data?.event_type === 'heartbeat';

    if (isTest || isAdminPath || isBot || isHeartbeat) {
      return new Response(
        JSON.stringify({
          success: true,
          filtered: isTest ? 'test_event' : isHeartbeat ? 'heartbeat' : 'internal_or_bot',
        }),
        { headers: CORS_HEADERS }
      );
    }

function normalizeEdgeTrafficSource(
  rawReferrer?: string | null,
  headerReferer?: string | null,
  pagePath?: string | null
): string {
  const clientRef = String(rawReferrer || '').trim();
  const lowerClient = clientRef.toLowerCase();

  // 1. Direct name match or raw URL match from client detection
  if (lowerClient === 'tiktok' || lowerClient.includes('tiktok') || lowerClient.includes('vm.tiktok.com') || lowerClient.includes('ttclid')) {
    return 'TikTok';
  }
  if (lowerClient === 'youtube' || lowerClient.includes('youtube') || lowerClient.includes('youtu.be')) {
    return 'YouTube';
  }
  if (lowerClient === 'facebook' || lowerClient.includes('facebook') || lowerClient.includes('fb.com') || lowerClient === 'fb' || lowerClient.includes('l.facebook.com') || lowerClient.includes('m.facebook.com')) {
    return 'Facebook';
  }
  if (lowerClient === 'instagram' || lowerClient.includes('instagram') || lowerClient === 'ig' || lowerClient.includes('l.instagram.com')) {
    return 'Instagram';
  }
  if (lowerClient === 'google' || lowerClient.includes('google.') || lowerClient.includes('gclid')) {
    return 'Google';
  }

  // 2. Query parameters in page_path (e.g., /?utm_source=tiktok or ?ttclid=...)
  const pathLower = String(pagePath || '').toLowerCase();
  if (pathLower.includes('utm_source=tiktok') || pathLower.includes('ttclid=')) return 'TikTok';
  if (pathLower.includes('utm_source=youtube') || pathLower.includes('utm_source=yt')) return 'YouTube';
  if (pathLower.includes('utm_source=facebook') || pathLower.includes('utm_source=fb') || pathLower.includes('fbclid=')) return 'Facebook';
  if (pathLower.includes('utm_source=instagram') || pathLower.includes('utm_source=ig')) return 'Instagram';
  if (pathLower.includes('utm_source=google') || pathLower.includes('gclid=')) return 'Google';

  // 3. Request Referer header fallback
  const headerLower = String(headerReferer || '').toLowerCase();
  if (headerLower.includes('tiktok.com') || headerLower.includes('vm.tiktok.com')) return 'TikTok';
  if (headerLower.includes('youtube.com') || headerLower.includes('youtu.be')) return 'YouTube';
  if (headerLower.includes('facebook.com') || headerLower.includes('fb.com') || headerLower.includes('m.facebook.com') || headerLower.includes('l.facebook.com')) return 'Facebook';
  if (headerLower.includes('instagram.com') || headerLower.includes('l.instagram.com')) return 'Instagram';
  if (headerLower.includes('google.')) return 'Google';

  if (clientRef && lowerClient !== 'direct') {
    return clientRef;
  }
  return 'Direct';
}

    const isMobile = /mobile/i.test(userAgent) ? 'mobile' : 'desktop';
    const country = context.request.headers.get('cf-ipcountry') || 'Unknown';
    const eventType = String(data.event_type || 'page_view').trim();
    const targetItem = data.item_id || data.productId || null;
    const resolvedReferrer = normalizeEdgeTrafficSource(
      data.referrer,
      context.request.headers.get('referer') || '',
      pagePath
    );

    if (db) {
      try {
        await db.exec(`
          CREATE TABLE IF NOT EXISTS store_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            event_type TEXT,
            session_id TEXT,
            page_path TEXT,
            device_type TEXT,
            item_id TEXT,
            referrer TEXT,
            country TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
          );
        `);
      } catch {}

      await db
        .prepare(
          `INSERT INTO store_events (event_type, session_id, page_path, item_id, referrer, country, device_type)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          eventType,
          data.session_id || 'anonymous',
          pagePath,
          targetItem,
          resolvedReferrer,
          country,
          isMobile
        )
        .run();
    }

    return new Response(JSON.stringify({ success: true }), {
      headers: CORS_HEADERS,
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: CORS_HEADERS,
    });
  }
};

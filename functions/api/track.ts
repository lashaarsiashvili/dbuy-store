import {
  recordStoreEventDriven,
  upsertHeartbeatSession,
  normalizeIsoUtc,
} from '../_helpers/analyticsAggregator';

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

function normalizeEdgeTrafficSource(
  rawReferrer?: string | null,
  headerReferer?: string | null,
  pagePath?: string | null
): string {
  const clientRef = String(rawReferrer || '').trim();
  const lowerClient = clientRef.toLowerCase();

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

  const pathLower = String(pagePath || '').toLowerCase();
  if (pathLower.includes('utm_source=tiktok') || pathLower.includes('ttclid=')) return 'TikTok';
  if (pathLower.includes('utm_source=youtube') || pathLower.includes('utm_source=yt')) return 'YouTube';
  if (pathLower.includes('utm_source=facebook') || pathLower.includes('utm_source=fb') || pathLower.includes('fbclid=')) return 'Facebook';
  if (pathLower.includes('utm_source=instagram') || pathLower.includes('utm_source=ig')) return 'Instagram';
  if (pathLower.includes('utm_source=google') || pathLower.includes('gclid=')) return 'Google';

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

export async function onRequestOptions() {
  return new Response(null, { headers: CORS_HEADERS });
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  try {
    const db = context.env?.DB;
    const data = await context.request
      .json<{
        event_id?: string;
        event_type?: string;
        type?: string;
        page_path?: string;
        item_id?: string;
        referrer?: string;
        session_id?: string;
        anon_id?: string;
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

    if (isTest || isAdminPath || isBot) {
      return new Response(
        JSON.stringify({
          success: true,
          filtered: isTest ? 'test_event' : 'internal_or_bot',
        }),
        { headers: CORS_HEADERS }
      );
    }

    const isMobile = /mobile/i.test(userAgent) ? 'mobile' : 'desktop';
    const country = context.request.headers.get('cf-ipcountry') || 'Unknown';
    const resolvedReferrer = normalizeEdgeTrafficSource(
      data.referrer,
      context.request.headers.get('referer') || '',
      pagePath
    );
    const nowIso = normalizeIsoUtc();

    // Heartbeats update ONLY `analytics_sessions.last_seen_at` (debounced to 60s),
    // never inserting rows into `store_events`.
    if (isHeartbeat) {
      let updated = false;
      if (db) {
        const res = await upsertHeartbeatSession(db, {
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
      return new Response(
        JSON.stringify({ success: true, heartbeat: true, updated }),
        { headers: CORS_HEADERS }
      );
    }

    const eventType = String(data.event_type || 'page_view').trim();
    const targetItem = data.item_id || data.productId || null;

    if (db) {
      const result = await recordStoreEventDriven(db, {
        eventId: data.event_id || null,
        eventType,
        sessionId: data.session_id || data.anon_id || 'anonymous',
        anonId: data.anon_id || null,
        pagePath,
        itemId: targetItem,
        referrer: resolvedReferrer,
        country,
        deviceType: isMobile,
        createdAtIso: nowIso,
      });
      return new Response(
        JSON.stringify({ success: true, deduplicated: result.deduplicated, event_id: result.eventId }),
        { headers: CORS_HEADERS }
      );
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

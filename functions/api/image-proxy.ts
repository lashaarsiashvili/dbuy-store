import { EventContext } from '@cloudflare/workers-types';
import { verifyAdminRequestDetailed, getOrderCorsHeaders } from '../_helpers/ordersDb';

const ALLOWED_IMAGE_HOSTS = [
  'dbuystore.com',
  'r2.dev',
  'amazon.com',
  'media-amazon.com',
  'ssl-images-amazon.com',
  'alicdn.com',
  'aliexpress-media.com',
  'ebayimg.com',
  'temu.com',
  'kwcdn.com',
  'googleusercontent.com',
  'shopify.com',
  'cdn.shopify.com',
  'raw.githubusercontent.com',
  'images.unsplash.com',
  'images.pexels.com',
  'cloudinary.com',
  'walmartimages.com',
];

const MAX_REDIRECTS = 3;

function isPrivateOrLocalHost(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host) return true;

  // Block localhost and internal DNS suffixes
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa')
  ) {
    return true;
  }

  // Block IPv6 literals (including ::1, ::ffff:127.0.0.1, fc00::, fe80::)
  if (host.includes(':')) {
    return true;
  }

  // Block raw IPv4 literals (covers 127.*, 10.*, 172.16-31.*, 192.168.*, 169.254.*, 0.*, etc.)
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    return true;
  }

  // Block decimal / octal / hex single-integer IP representations
  if (/^(?:\d+|0x[0-9a-f]+)$/i.test(host)) {
    return true;
  }

  return false;
}

function isAllowlistedHost(rawHostname: string): boolean {
  const host = rawHostname.toLowerCase().replace(/\.$/, '');
  return ALLOWED_IMAGE_HOSTS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

function parseAndValidateImageUrl(rawUrl: string): { ok: true; url: URL; allowlisted: boolean } | { ok: false; status: number; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, status: 400, error: 'Invalid URL' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, status: 400, error: 'Only HTTPS URLs are allowed' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, status: 400, error: 'Embedded credentials are not allowed' };
  }

  if (parsed.port && parsed.port !== '443') {
    return { ok: false, status: 400, error: 'Non-standard ports are not allowed' };
  }

  if (isPrivateOrLocalHost(parsed.hostname)) {
    return { ok: false, status: 403, error: 'Blocked internal or local host' };
  }

  return {
    ok: true,
    url: parsed,
    allowlisted: isAllowlistedHost(parsed.hostname),
  };
}

export async function onRequest(context: EventContext<any, any, any>): Promise<Response> {
  const { request, env } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: getOrderCorsHeaders(request),
    });
  }

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(JSON.stringify({ success: false, error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const reqUrl = new URL(request.url);
  const imageUrl = (reqUrl.searchParams.get('url') || '').trim();

  if (!imageUrl) {
    return new Response(JSON.stringify({ success: false, error: 'Missing URL' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let validation = parseAndValidateImageUrl(imageUrl);
  if (!validation.ok) {
    return new Response(JSON.stringify({ success: false, error: validation.error }), {
      status: validation.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Require admin auth if fetching a domain outside the legitimate CDN/marketplace allowlist
  let isAdminAuthorized = false;
  if (!validation.allowlisted) {
    const auth = await verifyAdminRequestDetailed(request, env);
    if (!auth.authorized) {
      return new Response(
        JSON.stringify({ success: false, error: 'Host not in image proxy allowlist' }),
        {
          status: auth.status === 401 ? 403 : auth.status,
          headers: { ...getOrderCorsHeaders(request), 'Content-Type': 'application/json' },
        }
      );
    }
    isAdminAuthorized = true;
  }

  try {
    let currentUrl = validation.url.toString();
    let response: Response | null = null;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const hopRes = await fetch(currentUrl, { redirect: 'manual' });
      if (hopRes.status >= 300 && hopRes.status < 400) {
        const location = hopRes.headers.get('Location');
        if (!location || hop === MAX_REDIRECTS) {
          return new Response(JSON.stringify({ success: false, error: 'Redirect blocked or exceeded limit' }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        const nextUrl = new URL(location, currentUrl).toString();
        const nextValidation = parseAndValidateImageUrl(nextUrl);
        if (!nextValidation.ok || (!nextValidation.allowlisted && !isAdminAuthorized)) {
          return new Response(JSON.stringify({ success: false, error: 'Redirect target is not allowed' }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        currentUrl = nextValidation.url.toString();
        continue;
      }
      response = hopRes;
      break;
    }

    if (!response || !response.ok) {
      return new Response(JSON.stringify({ success: false, error: 'Failed to fetch upstream image' }), {
        status: response?.status === 404 ? 404 : 502,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const rawContentType = (response.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (!rawContentType.startsWith('image/') || rawContentType.includes('svg')) {
      return new Response(JSON.stringify({ success: false, error: 'Upstream response is not a supported image' }), {
        status: 415,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const body = await response.blob();
    return new Response(body, {
      status: 200,
      headers: {
        'Access-Control-Allow-Origin': isAdminAuthorized ? getOrderCorsHeaders(request)['Access-Control-Allow-Origin'] : '*',
        'Content-Type': rawContentType,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=86400',
      },
    });
  } catch {
    return new Response(JSON.stringify({ success: false, error: 'Error proxying image' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

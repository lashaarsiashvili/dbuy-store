/**
 * functions/_helpers/klingAuth.ts
 *
 * Cloudflare Pages Function helper for Kling AI authentication.
 * Supports direct API key or JWT token generation from AccessKey + SecretKey using Web Crypto API.
 */

function base64UrlEncode(data: Uint8Array | string): string {
  let str: string;
  if (typeof data === 'string') {
    str = btoa(unescape(encodeURIComponent(data)));
  } else {
    let binary = '';
    const bytes = data;
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    str = btoa(binary);
  }
  return str.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Signs a JWT using HMAC-SHA256 via the native Web Crypto API.
 * Valid for 30 minutes, compatible with Kling AI international API specification.
 */
export async function signKlingJwt(accessKey: string, secretKey: string): Promise<string> {
  const header = { alg: 'HS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: accessKey,
    exp: now + 1800, // 30 mins
    nbf: now - 5,
  };

  const encHeader = base64UrlEncode(JSON.stringify(header));
  const encPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${encHeader}.${encPayload}`;

  const encoder = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secretKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(signingInput));
  const encSignature = base64UrlEncode(new Uint8Array(signature));

  return `${signingInput}.${encSignature}`;
}

/**
 * Resolves the Authorization Bearer header for Kling AI requests from Cloudflare Pages env.
 */
export async function getKlingAuthHeader(env: any, preferDirectKey = false): Promise<string> {
  const directKey = (env?.KLING_API_KEY || '').trim();
  const accessKey = (env?.KLING_ACCESS_KEY || '').trim();
  const secretKey = (env?.KLING_SECRET_KEY || '').trim();

  // Kling 4.0 endpoints require a direct console API key (AK/SK JWT is rejected with code 1002)
  if (preferDirectKey && directKey && !directKey.includes(':')) {
    return `Bearer ${directKey}`;
  }

  // If both AccessKey and SecretKey are configured, generate dynamic JWT (for v1/v3 endpoints)
  if (accessKey && secretKey) {
    const token = await signKlingJwt(accessKey, secretKey);
    return `Bearer ${token}`;
  }

  // If directKey has format "accessKey:secretKey", parse and generate JWT
  if (directKey && directKey.includes(':')) {
    const parts = directKey.split(':');
    if (parts.length === 2 && parts[0].trim() && parts[1].trim()) {
      const token = await signKlingJwt(parts[0].trim(), parts[1].trim());
      return `Bearer ${token}`;
    }
  }

  // Otherwise, use directKey as Bearer token
  if (directKey) {
    return `Bearer ${directKey}`;
  }

  throw new Error(
    'Kling AI credentials are not configured. Please set KLING_API_KEY (or KLING_ACCESS_KEY and KLING_SECRET_KEY) in Cloudflare Pages environment variables.'
  );
}

export const KLING_API_ORIGIN = 'https://api-singapore.klingai.com';
export const KLING_API_BASE = `${KLING_API_ORIGIN}/v1`;

export interface KlingResolvedModel {
  canonicalModel: 'kling-4.0-flash' | 'kling-4.0' | 'kling-v3' | string;
  displayName: string;
  isKling4: boolean;
  primaryEndpoint: string;
  fallbackEndpoint?: string;
}

/**
 * Maps UI labels and model aliases ("4.0 Flash", "4.0 Pro", "Kling v3")
 * to valid Kling International API endpoints and canonical model identifiers.
 */
export function resolveKlingModelMapping(rawModelName?: string): KlingResolvedModel {
  const raw = String(rawModelName || 'kling-4.0-flash').trim();
  const norm = raw.toLowerCase().replace(/\s+/g, ' ');

  if (
    norm === '4.0 flash' ||
    norm === 'kling 4.0 flash' ||
    norm === 'kling-4.0-flash' ||
    norm === 'kling-4-0-flash' ||
    norm === 'kling-4.0-flash-i2v'
  ) {
    return {
      canonicalModel: 'kling-4.0-flash',
      displayName: '4.0 Flash',
      isKling4: true,
      primaryEndpoint: `${KLING_API_ORIGIN}/image-to-video/kling-4.0-flash`,
      fallbackEndpoint: `${KLING_API_BASE}/videos/image2video`,
    };
  }

  if (
    norm === '4.0 pro' ||
    norm === 'kling 4.0 pro' ||
    norm === 'kling-4.0' ||
    norm === 'kling-4.0-pro' ||
    norm === 'kling-4-0' ||
    norm === 'kling-4-0-pro'
  ) {
    return {
      canonicalModel: 'kling-4.0',
      displayName: '4.0 Pro',
      isKling4: true,
      primaryEndpoint: `${KLING_API_ORIGIN}/image-to-video/kling-4.0`,
      fallbackEndpoint: `${KLING_API_BASE}/videos/image2video`,
    };
  }

  if (
    norm === 'kling v3' ||
    norm === 'v3' ||
    norm === 'kling-v3' ||
    norm === 'kling-3.0' ||
    norm === 'kling-v3-0'
  ) {
    return {
      canonicalModel: 'kling-v3',
      displayName: 'Kling v3',
      isKling4: false,
      primaryEndpoint: `${KLING_API_BASE}/videos/image2video`,
    };
  }

  if (norm.startsWith('kling-4.0') || norm.startsWith('kling-4-0')) {
    const slug = norm.replace('kling-4-0', 'kling-4.0');
    return {
      canonicalModel: slug,
      displayName: raw,
      isKling4: true,
      primaryEndpoint: `${KLING_API_ORIGIN}/image-to-video/${slug}`,
      fallbackEndpoint: `${KLING_API_BASE}/videos/image2video`,
    };
  }

  return {
    canonicalModel: raw || 'kling-v3',
    displayName: raw || 'Kling v3',
    isKling4: false,
    primaryEndpoint: `${KLING_API_BASE}/videos/image2video`,
  };
}

export async function parseKlingHttpResponse(resp: Response): Promise<{
  rawText: string;
  parsedJson: any;
}> {
  const rawText = await resp.text().catch(() => '');
  let parsedJson: any = {};
  if (rawText) {
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      parsedJson = {};
    }
  }
  return { rawText, parsedJson };
}

export function formatKlingDetailedError(params: {
  statusCode: number;
  statusText?: string;
  requestUrl: string;
  responseText?: string;
  parsedJson?: any;
  modelUsed?: string;
  contextLabel?: string;
}): {
  message: string;
  errorType: 'not_found' | 'auth' | 'credit' | 'safety' | 'network' | 'server' | 'general';
  detailText: string;
} {
  const {
    statusCode,
    statusText = '',
    requestUrl,
    responseText = '',
    parsedJson = {},
    modelUsed = '',
    contextLabel = 'Kling AI Generation Failed',
  } = params;

  const code = parsedJson?.code;
  const rawJsonMsg = String(
    parsedJson?.message || parsedJson?.msg || parsedJson?.error_description || ''
  ).trim();
  const isGenericNoMsg =
    !rawJsonMsg || rawJsonMsg.toLowerCase() === 'no message available';

  const snippet = responseText.replace(/\s+/g, ' ').trim().slice(0, 400);
  const httpDesc = statusText ? `${statusCode} ${statusText}` : String(statusCode);

  let detailText = '';
  if (!isGenericNoMsg) {
    detailText = rawJsonMsg;
    if (parsedJson?.error && String(parsedJson.error).toLowerCase() !== rawJsonMsg.toLowerCase()) {
      detailText = `${parsedJson.error} — ${rawJsonMsg}`;
    }
  } else if (parsedJson?.error) {
    detailText = `${parsedJson.error}${parsedJson?.path ? ` (path: ${parsedJson.path})` : ''}`;
  } else if (snippet) {
    detailText = snippet;
  } else {
    detailText = `HTTP ${httpDesc} with empty response body`;
  }

  const lowerAll = `${rawJsonMsg} ${detailText} ${snippet}`.toLowerCase();

  if (
    statusCode === 401 ||
    statusCode === 403 ||
    lowerAll.includes('unauthorized') ||
    lowerAll.includes('invalid token') ||
    lowerAll.includes('invalid api key') ||
    lowerAll.includes('signature')
  ) {
    return {
      message: `Kling AI Authentication Error (${statusCode}) at ${requestUrl}: ${detailText}`,
      errorType: 'auth',
      detailText,
    };
  }

  if (
    statusCode === 402 ||
    statusCode === 429 ||
    lowerAll.includes('balance') ||
    lowerAll.includes('credit') ||
    lowerAll.includes('insufficient') ||
    lowerAll.includes('quota') ||
    code === 1001
  ) {
    return {
      message: `Kling AI Quota/Balance Error (${statusCode}) at ${requestUrl}: ${detailText}`,
      errorType: 'credit',
      detailText,
    };
  }

  if (
    lowerAll.includes('risk') ||
    lowerAll.includes('safety') ||
    lowerAll.includes('nsfw') ||
    lowerAll.includes('violation')
  ) {
    return {
      message: `Kling AI Content Safety (${statusCode}) at ${requestUrl}: ${detailText}`,
      errorType: 'safety',
      detailText,
    };
  }

  if (statusCode === 404) {
    const modelNote = modelUsed ? ` [model=${modelUsed}]` : '';
    return {
      message: `${contextLabel} (404)${modelNote} at ${requestUrl}: ${detailText}`,
      errorType: 'not_found',
      detailText,
    };
  }

  if (statusCode >= 500 || statusCode === 0) {
    return {
      message: `${contextLabel} (${statusCode || 'network'}) at ${requestUrl}: ${detailText}`,
      errorType: statusCode === 0 ? 'network' : 'server',
      detailText,
    };
  }

  return {
    message: `${contextLabel} (${statusCode}) at ${requestUrl}: ${detailText}`,
    errorType: 'general',
    detailText,
  };
}


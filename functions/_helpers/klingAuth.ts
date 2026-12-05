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
export async function getKlingAuthHeader(env: any): Promise<string> {
  const directKey = (env?.KLING_API_KEY || '').trim();
  const accessKey = (env?.KLING_ACCESS_KEY || '').trim();
  const secretKey = (env?.KLING_SECRET_KEY || '').trim();

  // If both AccessKey and SecretKey are configured, generate dynamic JWT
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

export const KLING_API_BASE = 'https://api-singapore.klingai.com/v1';

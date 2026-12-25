// Private R2 streaming endpoint: GET /api/downloads/stream?token=<signedToken>
// Verifies short-lived HMAC-SHA256 signature & expiration, checks strict storage path confinement,
// and streams .zip bytes from private R2 bucket with Content-Disposition: attachment.

import {
  resolvePrivateR2Bucket,
  sanitizeDownloadFileName,
  validatePrivateStoragePath,
  verifyDownloadToken,
} from '../../_helpers/digitalDownloads';

export const onRequest = async (context: { request: Request; env: any }) => {
  const { request, env } = context;

  if (request.method !== 'GET') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  try {
    const url = new URL(request.url);
    const token = url.searchParams.get('token') || '';
    const payload = await verifyDownloadToken(token, env);
    if (!payload) {
      return new Response('Download link is invalid or has expired.', {
        status: 403,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    if (!validatePrivateStoragePath(payload.storagePath)) {
      return new Response('Invalid asset path.', { status: 403 });
    }

    const privateBucket = resolvePrivateR2Bucket(env);
    if (!privateBucket || typeof privateBucket.get !== 'function') {
      return new Response('Private storage bucket unavailable.', { status: 503 });
    }

    const obj = await privateBucket.get(payload.storagePath);
    if (!obj || !obj.body) {
      return new Response('File not found in private storage.', { status: 404 });
    }

    const safeFileName = sanitizeDownloadFileName(payload.fileName);
    return new Response(obj.body, {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${safeFileName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store, max-age=0',
      },
    });
  } catch (err: any) {
    console.error('[GET /api/downloads/stream] Error:', err);
    return new Response('Failed to stream digital file.', { status: 500 });
  }
};

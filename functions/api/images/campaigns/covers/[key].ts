// Cloudflare Pages Function: GET /api/images/campaigns/covers/:key
// Serves generated or uploaded campaign cover images strictly from the isolated R2 prefix `campaigns/covers/`.
// Never reads, writes, or modifies `products/` or `billboards/` R2 objects.

interface Env {
  R2?: R2Bucket;
  R2_BUCKET?: R2Bucket;
  MEDIA_BUCKET?: R2Bucket;
  BUCKET?: R2Bucket;
}

export const onRequestGet: PagesFunction<Env> = async ({ env, params }) => {
  const rawKey = String(params?.key || '').trim();
  // Strict filename allowlist blocks any path traversal (`..`, `/`, `\`)
  if (!rawKey || !/^[a-zA-Z0-9._-]+$/.test(rawKey) || rawKey.includes('..')) {
    return new Response('Invalid cover image key', { status: 400 });
  }

  const bucket = env?.R2 || env?.R2_BUCKET || env?.MEDIA_BUCKET || env?.BUCKET;
  if (!bucket || typeof bucket.get !== 'function') {
    return new Response('R2 storage binding not configured', { status: 503 });
  }

  const objectKey = `campaigns/covers/${rawKey}`;
  const object = await bucket.get(objectKey);
  if (!object) {
    return new Response('Campaign cover image not found', { status: 404 });
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  if (!headers.get('Content-Type')) {
    if (rawKey.endsWith('.jpg') || rawKey.endsWith('.jpeg')) headers.set('Content-Type', 'image/jpeg');
    else if (rawKey.endsWith('.webp')) headers.set('Content-Type', 'image/webp');
    else headers.set('Content-Type', 'image/png');
  }
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  return new Response(object.body, { status: 200, headers });
};

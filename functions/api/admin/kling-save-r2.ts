/**
 * functions/api/admin/kling-save-r2.ts
 *
 * Cloudflare Pages Function endpoint: POST /api/admin/kling-save-r2
 * Downloads a generated promotional video from Kling AI and saves it permanently
 * into Cloudflare R2 under the dedicated "promo-videos/" prefix.
 *
 * CRITICAL RULE: NEVER modifies, overwrites, or alters any product records in D1.
 */

interface Env {
  R2?: any;
  R2_BUCKET?: any;
  MEDIA_BUCKET?: any;
  BUCKET?: any;
  [key: string]: any;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Slug',
  'Cache-Control': 'no-cache, no-store, must-revalidate',
};

const R2_PUBLIC_BASE = 'https://pub-27ddbcb3c0b9415685d441c14a264005.r2.dev';

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (request.method !== 'POST') {
    return new Response(
      JSON.stringify({ success: false, error: 'Method not allowed. Use POST.' }),
      { status: 405, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  }

  try {
    const body = (await request.json().catch(() => ({}))) as any;
    const videoUrl = String(body.videoUrl || body.url || '').trim();
    const videoBase64 = typeof body.videoBase64 === 'string' ? body.videoBase64.trim() : '';
    const mimeType = String(body.mimeType || 'video/mp4').toLowerCase();
    const title = String(body.title || 'promo-video').trim();

    const r2Bucket = env.R2_BUCKET || env.R2 || env.MEDIA_BUCKET || env.BUCKET;
    if (!r2Bucket || typeof r2Bucket.put !== 'function') {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Cloudflare R2 bucket binding is not available in this environment.',
        }),
        { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    let videoBuffer: Uint8Array;
    const isWebm = mimeType.includes('webm');
    const ext = isWebm ? 'webm' : 'mp4';

    if (videoBase64.length > 100) {
      const cleaned = videoBase64.replace(/^data:[^;]+;base64,/, '');
      const binaryStr = atob(cleaned);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      videoBuffer = bytes;
    } else if (videoUrl && videoUrl.startsWith('http')) {
      const videoResponse = await fetch(videoUrl);
      if (!videoResponse.ok) {
        return new Response(
          JSON.stringify({
            success: false,
            error: `Failed to download video from Kling AI (HTTP ${videoResponse.status}).`,
          }),
          { status: 502, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }
      const arrayBuf = await videoResponse.arrayBuffer();
      videoBuffer = new Uint8Array(arrayBuf);
    } else {
      return new Response(
        JSON.stringify({ success: false, error: 'Valid videoUrl or videoBase64 is required to save to R2.' }),
        { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    if (videoBuffer.length < 1024) {
      return new Response(
        JSON.stringify({ success: false, error: 'Video file appears corrupted or empty.' }),
        { status: 502, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    const baseSlug = slugify(title).slice(0, 40) || 'promo-video';
    const uniqueId = `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const fileName = `${baseSlug}-kling-9x16-${uniqueId}.${ext}`;
    const objectKey = `promo-videos/${fileName}`;
    const publicUrl = `${R2_PUBLIC_BASE}/${objectKey}`;

    await r2Bucket.put(objectKey, videoBuffer, {
      httpMetadata: {
        contentType: isWebm ? 'video/webm' : 'video/mp4',
        cacheControl: 'public, max-age=31536000, immutable',
      },
      customMetadata: {
        source: 'kling-ai-video',
        aspectRatio: '9:16',
        createdAt: new Date().toISOString(),
      },
    });

    return new Response(
      JSON.stringify({
        success: true,
        url: publicUrl,
        key: objectKey,
        fileName,
        sizeBytes: videoBuffer.length,
        message: 'Video successfully saved to Cloudflare R2 under /promo-videos/ prefix.',
      }),
      { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        success: false,
        error: err?.message || 'Server error saving video to Cloudflare R2.',
      }),
      { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  }
};

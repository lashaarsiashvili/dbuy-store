// Cloudflare Pages Function: POST /api/collages/upload-cover
// Uploads a campaign cover image strictly under the isolated R2 prefix `campaigns/covers/`.
// Supports both JSON ({ base64Data, mimeType, campaignId }) and multipart/form-data.
// STRICT SAFETY: Never touches `products/` or `billboards/` R2 objects or any existing D1 product rows.

import { verifyAdminRequestDetailed, getOrderCorsHeaders } from '../../_helpers/ordersDb';
import { jsonCollageResponse, parseRequestJsonSafely, sanitizeSafeId } from '../../_helpers/collagesDb';

interface Env {
  DB?: D1Database;
  R2?: R2Bucket;
  R2_BUCKET?: R2Bucket;
  MEDIA_BUCKET?: R2Bucket;
  BUCKET?: R2Bucket;
  ADMIN_SECRET_SLUG?: string;
  ADMIN_EMAIL?: string;
  ADMIN_EMAILS?: string;
}

const ALLOWED_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
};

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export const onRequestOptions: PagesFunction<Env> = async ({ request }) => {
  return new Response(null, { status: 204, headers: getOrderCorsHeaders(request) });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const auth = await verifyAdminRequestDetailed(request, env);
    if (!auth.authorized) {
      return jsonCollageResponse(
        request,
        { success: false, error: auth.reason || 'Unauthorized: Admin access required.' },
        auth.status || 401
      );
    }

    const bucket = env?.R2 || env?.R2_BUCKET || env?.MEDIA_BUCKET || env?.BUCKET;
    if (!bucket || typeof bucket.put !== 'function') {
      return jsonCollageResponse(
        request,
        { success: false, error: 'Cloudflare R2 binding is not configured in this environment.' },
        503
      );
    }

    const contentType = (request.headers.get('content-type') || '').toLowerCase();
    let buffer: Uint8Array;
    let mimeType = '';
    let ext = '';
    let safeCampaignId = 'campaign';

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file');
      if (!(file instanceof File) || file.size === 0) {
        return jsonCollageResponse(
          request,
          { success: false, error: 'Please select a valid image file.' },
          400
        );
      }
      mimeType = (file.type || '').toLowerCase();
      ext = ALLOWED_MIME[mimeType] || '';
      if (!ext) {
        return jsonCollageResponse(
          request,
          { success: false, error: 'Only PNG, JPG, and WebP images are supported.' },
          400
        );
      }
      if (file.size > MAX_BYTES) {
        return jsonCollageResponse(
          request,
          { success: false, error: 'Image must be 8 MB or smaller.' },
          413
        );
      }
      safeCampaignId = sanitizeSafeId(formData.get('campaignId'), 'campaign').slice(0, 40);
      buffer = new Uint8Array(await file.arrayBuffer());
    } else {
      const parsed = await parseRequestJsonSafely(request);
      if (!parsed.ok) {
        return jsonCollageResponse(request, { success: false, error: parsed.error }, 400);
      }
      const body = parsed.data || {};
      mimeType = String(body.mimeType || '').toLowerCase();
      ext = ALLOWED_MIME[mimeType] || '';
      if (!ext) {
        return jsonCollageResponse(
          request,
          { success: false, error: 'Only PNG, JPG, and WebP images are supported.' },
          400
        );
      }
      const rawBase64 = String(body.base64Data || '')
        .replace(/^data:image\/[a-z+]+;base64,/i, '')
        .trim();
      if (!rawBase64) {
        return jsonCollageResponse(
          request,
          { success: false, error: 'Image data is empty.' },
          400
        );
      }
      buffer = base64ToUint8Array(rawBase64);
      if (buffer.length > MAX_BYTES) {
        return jsonCollageResponse(
          request,
          { success: false, error: 'Image must be 8 MB or smaller.' },
          413
        );
      }
      safeCampaignId = sanitizeSafeId(body.campaignId, 'campaign').slice(0, 40);
    }

    const fileName = `cover-${safeCampaignId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
    const objectKey = `campaigns/covers/${fileName}`;

    await bucket.put(objectKey, buffer, {
      httpMetadata: {
        contentType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
        cacheControl: 'public, max-age=31536000, immutable',
      },
    });

    return jsonCollageResponse(request, {
      success: true,
      url: `/api/images/campaigns/covers/${fileName}`,
      key: objectKey,
      storage: 'r2',
    });
  } catch (err: any) {
    console.error('[CF-COLLAGE-UPLOAD-COVER]', err);
    return jsonCollageResponse(
      request,
      { success: false, error: err?.message || 'Failed to upload campaign cover image.' },
      500
    );
  }
};

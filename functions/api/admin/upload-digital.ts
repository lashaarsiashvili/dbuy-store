// Admin-only endpoint: POST /api/admin/upload-digital
// Validates a .zip archive (extension + MIME + PKZIP magic bytes) and uploads it strictly to PRIVATE R2 storage.
// NEVER uploads to public R2 prefixes or returns a public URL.

import { getOrderCorsHeaders, verifyAdminRequestDetailed } from '../../_helpers/ordersDb';
import {
  ALLOWED_ZIP_MIME_TYPES,
  DEFAULT_MAX_DOWNLOADS,
  MAX_DIGITAL_ZIP_BYTES,
  isValidZipMagicBytes,
  resolvePrivateR2Bucket,
  sanitizeDownloadFileName,
} from '../../_helpers/digitalDownloads';

export const onRequest = async (context: { request: Request; env: any }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ success: false, error: 'Method Not Allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const auth = await verifyAdminRequestDetailed(request, env);
  if (!auth.authorized) {
    return new Response(
      JSON.stringify({ success: false, error: auth.reason || 'Unauthorized: Admin access required' }),
      { status: auth.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  try {
    const contentType = request.headers.get('content-type') || '';
    if (!contentType.includes('multipart/form-data')) {
      return new Response(
        JSON.stringify({ success: false, error: 'Only multipart/form-data is supported' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const formData = await request.formData();
    const file = (formData.get('file') || formData.get('zip')) as File | null;
    if (!file || !(file instanceof File) || file.size <= 0) {
      return new Response(JSON.stringify({ success: false, error: 'No .zip file provided' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const originalName = String(file.name || '').trim();
    if (!originalName.toLowerCase().endsWith('.zip')) {
      return new Response(
        JSON.stringify({ success: false, error: 'Only .zip archive files are permitted' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const mimeType = String(file.type || '').split(';')[0].trim().toLowerCase();
    if (mimeType && !ALLOWED_ZIP_MIME_TYPES.has(mimeType)) {
      return new Response(
        JSON.stringify({
          success: false,
          error: `Unsupported MIME type (${mimeType}). Expected application/zip.`,
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (file.size > MAX_DIGITAL_ZIP_BYTES) {
      return new Response(
        JSON.stringify({
          success: false,
          error: `ZIP exceeds maximum allowed size of ${Math.round(MAX_DIGITAL_ZIP_BYTES / (1024 * 1024))} MB`,
        }),
        { status: 413, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!isValidZipMagicBytes(bytes)) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Invalid archive signature. Please upload a valid .zip file.',
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const privateBucket = resolvePrivateR2Bucket(env);
    if (!privateBucket || typeof privateBucket.put !== 'function') {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Private storage bucket binding (R2_PRIVATE) is not configured. Refusing to store .zip in a public bucket.',
        }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const safeFileName = sanitizeDownloadFileName(originalName);
    const productIdRaw = String(formData.get('productId') || 'unassigned').replace(/[^a-zA-Z0-9_-]/g, '');
    const version = String(formData.get('version') || '1.0').trim().slice(0, 32) || '1.0';
    const maxDownloadsRaw = Number(formData.get('maxDownloads') || DEFAULT_MAX_DOWNLOADS);
    const maxDownloads = Number.isFinite(maxDownloadsRaw) && maxDownloadsRaw > 0
      ? Math.min(100, Math.round(maxDownloadsRaw))
      : DEFAULT_MAX_DOWNLOADS;

    const uniqueId = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const storagePath = `digital/${productIdRaw || 'unassigned'}/${uniqueId}-${safeFileName}`;

    await privateBucket.put(storagePath, bytes, {
      httpMetadata: {
        contentType: 'application/zip',
        contentDisposition: `attachment; filename="${safeFileName}"`,
        cacheControl: 'private, no-store, max-age=0',
      },
    });

    return new Response(
      JSON.stringify({
        success: true,
        digitalFile: {
          storagePath,
          fileName: safeFileName,
          sizeBytes: bytes.length,
          mimeType: 'application/zip',
          version,
          maxDownloads,
        },
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    console.error('[upload-digital] Error:', err);
    return new Response(
      JSON.stringify({ success: false, error: 'Digital file upload failed' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
};

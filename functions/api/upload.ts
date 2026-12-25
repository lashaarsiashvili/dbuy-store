/**
 * /functions/api/upload.ts
 *
 * Cloudflare Pages Function route handler for /api/upload.
 * Uploads binary image assets directly to Cloudflare R2 bucket without Base64 storage in D1.
 *
 * Supports:
 * - Native Cloudflare Pages R2 bucket binding (env.R2)
 *
 * Returns:
 * { success: true, url: "https://pub-27ddbcb3c0b9415685d441c14a264005.r2.dev/products/<filename>", key: "products/<filename>" }
 */

import { verifyAdminRequestDetailed, getOrderCorsHeaders } from '../_helpers/ordersDb';

export interface Env {
  DB?: any;
  R2?: any; // Native binding
  [key: string]: any;
}

export interface EventContext<Env = any> {
  request: Request;
  env: Env;
  params?: Record<string, string>;
  data?: Record<string, any>;
}

export type PagesFunction<Env = any> = (context: EventContext<Env>) => Promise<Response> | Response;

const ALLOWED_IMAGE_MIME_TYPES = new Map<string, string>([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
]);

const ALLOWED_VIDEO_MIME_TYPES = new Map<string, string>([
  ['video/mp4', 'mp4'],
  ['video/webm', 'webm'],
]);

const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_VIDEO_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
const ALLOWED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'webm']);

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function generateCleanFileName(originalName: string, title?: string, mimeType?: string): { fileName: string; extension: string } {
  const normalizedMime = String(mimeType || '').split(';')[0].trim().toLowerCase();
  let ext = ALLOWED_IMAGE_MIME_TYPES.get(normalizedMime) || ALLOWED_VIDEO_MIME_TYPES.get(normalizedMime) || 'webp';

  if (!ALLOWED_IMAGE_MIME_TYPES.has(normalizedMime) && !ALLOWED_VIDEO_MIME_TYPES.has(normalizedMime) && originalName && originalName.includes('.')) {
    const rawExt = originalName.split('.').pop()?.toLowerCase();
    if (rawExt && ALLOWED_EXTENSIONS.has(rawExt)) {
      ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
    }
  }

  const baseSlug = title ? slugify(title) : (originalName ? slugify(originalName.replace(/\.[^/.]+$/, '')) : 'product');
  const safeBase = (baseSlug.slice(0, 40) || 'product');
  const uniqueSuffix = `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const fileName = `${safeBase}-${uniqueSuffix}.${ext}`;

  return { fileName, extension: ext };
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return new Response(
      JSON.stringify({ success: false, error: 'Method not allowed' }),
      { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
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
    let productTitle = '';

    // Handle multipart/form-data (Standard binary upload from browser File input)
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      productTitle = (formData.get('title') as string) || (formData.get('name') as string) || '';
      const rawPrefix = String((formData.get('folder') as string) || (formData.get('prefix') as string) || 'products').trim();
      const cleanPrefix = rawPrefix === 'promo-videos' ? 'promo-videos' : 'products';

      const fileEntries = formData.getAll('files').concat(formData.getAll('file')).filter((f): f is File => f instanceof File && f.size > 0);

      if (fileEntries.length === 0) {
        return new Response(
          JSON.stringify({ success: false, error: 'No file provided in form-data' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const r2Bucket = env.R2_BUCKET || env.R2 || env.MEDIA_BUCKET || env.BUCKET;
      if (!r2Bucket || typeof r2Bucket.put !== 'function') {
        return new Response(
          JSON.stringify({
            success: false,
            error: 'R2 storage binding "R2_BUCKET" not configured in Cloudflare environment.',
          }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const uploadedUrls: string[] = [];
      const uploadedResults = [];

      for (const file of fileEntries.slice(0, 5)) {
        const originalFilename = String(file.name || '').trim();
        const lowerName = originalFilename.toLowerCase();
        const rawExt = lowerName.includes('.') ? lowerName.split('.').pop() || '' : '';
        const mimeType = String(file.type || '').split(';')[0].trim().toLowerCase();

        // Block SVG uploads explicitly
        if (mimeType.includes('svg') || rawExt === 'svg' || rawExt === 'svgz') {
          return new Response(
            JSON.stringify({ success: false, error: 'SVG uploads are not allowed.' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Never store digital product .zip archives in the public media bucket
        if (rawExt === 'zip' || mimeType === 'application/zip' || mimeType === 'application/x-zip-compressed' || mimeType === 'application/x-zip') {
          return new Response(
            JSON.stringify({
              success: false,
              error: 'ZIP files cannot be uploaded to public media storage. Use /api/admin/upload-digital instead.',
            }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const isAllowedImage = ALLOWED_IMAGE_MIME_TYPES.has(mimeType);
        const isAllowedVideo = ALLOWED_VIDEO_MIME_TYPES.has(mimeType);
        if (!isAllowedImage && !isAllowedVideo) {
          return new Response(
            JSON.stringify({
              success: false,
              error: 'Unsupported file type. Allowed: JPEG, PNG, WebP, GIF, MP4, WebM.',
            }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        if (rawExt && !ALLOWED_EXTENSIONS.has(rawExt)) {
          return new Response(
            JSON.stringify({
              success: false,
              error: 'Unsupported file extension. Allowed: jpg, jpeg, png, webp, gif, mp4, webm.',
            }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const maxSize = isAllowedVideo ? MAX_VIDEO_SIZE_BYTES : MAX_IMAGE_SIZE_BYTES;
        if (file.size > maxSize) {
          return new Response(
            JSON.stringify({
              success: false,
              error: isAllowedVideo
                ? 'Video file exceeds maximum allowed size of 50 MB.'
                : 'Image file exceeds maximum allowed size of 10 MB.',
            }),
            { status: 413, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const arrayBuf = await file.arrayBuffer();
        const fileBuffer = new Uint8Array(arrayBuf);

        const { fileName } = generateCleanFileName(originalFilename || 'product.webp', productTitle, mimeType);
        const objectKey = `${cleanPrefix}/${fileName}`;
        const publicUrl = `https://pub-27ddbcb3c0b9415685d441c14a264005.r2.dev/${cleanPrefix}/${fileName}`;

        await r2Bucket.put(objectKey, fileBuffer, {
          httpMetadata: {
            contentType: mimeType,
            cacheControl: 'public, max-age=31536000, immutable',
          },
        });

        uploadedUrls.push(publicUrl);
        uploadedResults.push({
          url: publicUrl,
          key: objectKey,
          filename: fileName,
          size: fileBuffer.length,
          mimeType,
        });
      }

      return new Response(
        JSON.stringify({
          success: true,
          url: uploadedUrls[0],
          urls: uploadedUrls,
          results: uploadedResults,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    } 
    else {
      return new Response(
        JSON.stringify({ success: false, error: 'Only multipart/form-data is supported' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
  } catch (err: any) {
    console.error('[Cloudflare Pages /api/upload error]:', err);
    return new Response(
      JSON.stringify({ success: false, error: 'Upload processing failed' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
};

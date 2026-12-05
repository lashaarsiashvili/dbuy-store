/**
 * functions/api/admin/kling-generate.ts
 *
 * Cloudflare Pages Function endpoint: POST /api/admin/kling-generate
 * Initiates an Image-to-Video generation task on Kling AI (International API).
 * Never mutates or alters any product records in D1 or images in R2.
 */

import { getKlingAuthHeader, KLING_API_BASE } from '../../_helpers/klingAuth';

interface Env {
  KLING_API_KEY?: string;
  KLING_ACCESS_KEY?: string;
  KLING_SECRET_KEY?: string;
  [key: string]: any;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Slug',
  'Cache-Control': 'no-cache, no-store, must-revalidate',
};

function formatKlingError(statusCode: number, rawData: any): { message: string; errorType: string } {
  const code = rawData?.code;
  const msg = rawData?.message || rawData?.msg || 'Kling AI request failed';
  const lowerMsg = String(msg).toLowerCase();

  if (statusCode === 401 || statusCode === 403 || lowerMsg.includes('unauthorized') || lowerMsg.includes('token') || lowerMsg.includes('auth')) {
    return {
      message: 'Kling AI Authentication Error: Invalid or expired API credentials. Please verify KLING_API_KEY in your Cloudflare environment.',
      errorType: 'auth',
    };
  }

  if (statusCode === 402 || lowerMsg.includes('balance') || lowerMsg.includes('credit') || lowerMsg.includes('insufficient') || code === 1001) {
    return {
      message: 'Kling AI Balance Alert: Insufficient credits or quota in your Kling account to generate video. Please top up your Kling AI credits.',
      errorType: 'credit',
    };
  }

  if (lowerMsg.includes('risk') || lowerMsg.includes('safety') || lowerMsg.includes('nsfw') || lowerMsg.includes('violation')) {
    return {
      message: `Kling AI Content Safety: ${msg}. Please adjust the prompt or product image.`,
      errorType: 'safety',
    };
  }

  return {
    message: `Kling AI Generation Failed (${statusCode}): ${msg}`,
    errorType: 'general',
  };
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
    let authHeader: string;
    try {
      authHeader = await getKlingAuthHeader(env);
    } catch (authErr: any) {
      return new Response(
        JSON.stringify({
          success: false,
          error: authErr?.message || 'Kling AI API key is missing.',
          errorType: 'auth',
        }),
        { status: 401, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    const body = (await request.json().catch(() => ({}))) as any;
    const rawImage = String(body.imageUrl || body.image || '').trim();
    const prompt = String(body.prompt || '').trim();
    const negativePrompt = String(
      body.negativePrompt ||
        body.negative_prompt ||
        'people, person, human model, hands, faces, 2D picture frame, flat photo card, collage, infographic text overlays, watermarks, blurry, distortion, low quality, glitch, deformed'
    ).trim();
    const duration = String(body.duration === 10 || body.duration === '10' ? '10' : '5');
    const aspectRatio = String(body.aspectRatio || body.aspect_ratio || '9:16');
    const qualityMode = String(body.mode || 'std').toLowerCase() === 'pro' ? 'pro' : 'std';
    const modelName = String(body.modelName || body.model_name || 'kling-4.0-flash').trim();

    if (
      !rawImage ||
      rawImage.toLowerCase().startsWith('data:image/svg+xml') ||
      /placeholder|no[-_]?image|dummyimage/i.test(rawImage)
    ) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Real product image is required. Placeholder or SVG fallback images are prohibited.',
          errorType: 'validation',
        }),
        { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    if (!prompt) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Motion prompt is required for video generation.',
          errorType: 'validation',
        }),
        { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    // Resolve image URL if relative
    let resolvedImage = rawImage;
    if (resolvedImage.startsWith('/uploads/')) {
      resolvedImage = `https://www.dbuystore.com${resolvedImage}`;
    }

    let endpoint = `${KLING_API_BASE}/videos/image2video`;
    const payload: Record<string, any> = {
      image: resolvedImage,
      prompt,
      duration,
      mode: qualityMode,
    };

    if (modelName.startsWith('kling-4.0')) {
      endpoint = `${KLING_API_BASE}/image-to-video/${modelName}`;
    } else {
      payload.model_name = modelName;
    }

    if (negativePrompt) {
      payload.negative_prompt = negativePrompt;
    }
    if (aspectRatio) {
      payload.aspect_ratio = aspectRatio;
    }

    const klingRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authHeader,
      },
      body: JSON.stringify(payload),
    });

    const resJson = (await klingRes.json().catch(() => ({}))) as any;

    if (!klingRes.ok || resJson?.code !== 0) {
      const errInfo = formatKlingError(klingRes.status, resJson);
      return new Response(
        JSON.stringify({
          success: false,
          error: errInfo.message,
          errorType: errInfo.errorType,
          rawResponse: resJson,
        }),
        { status: klingRes.status >= 400 ? klingRes.status : 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    const taskData = resJson.data || {};
    return new Response(
      JSON.stringify({
        success: true,
        taskId: taskData.task_id,
        status: taskData.task_status || 'submitted',
        createdAt: taskData.created_at,
        data: taskData,
      }),
      { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        success: false,
        error: err?.message || 'Server error initiating Kling AI video task.',
        errorType: 'server',
      }),
      { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  }
};

/**
 * functions/api/admin/kling-generate.ts
 *
 * Cloudflare Pages Function endpoint: POST /api/admin/kling-generate
 * Initiates an Image-to-Video generation task on Kling AI (International API).
 * Properly maps "4.0 Flash", "4.0 Pro", and "Kling v3" to valid endpoints & schemas.
 * Never mutates or alters any product records in D1 or images in R2.
 */

import {
  formatKlingDetailedError,
  getKlingAuthHeader,
  parseKlingHttpResponse,
  resolveKlingModelMapping,
} from '../../_helpers/klingAuth';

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

function buildKling4Payload(params: {
  resolvedImage: string;
  prompt: string;
  negativePrompt: string;
  duration: string;
  aspectRatio: string;
  qualityMode: 'std' | 'pro';
}) {
  const fullPrompt = params.negativePrompt
    ? `${params.prompt}\n\nAvoid: ${params.negativePrompt}`
    : params.prompt;

  return {
    contents: [
      {
        type: 'prompt',
        text: fullPrompt,
      },
      {
        type: 'image',
        url: params.resolvedImage,
        role: 'first_frame',
      },
    ],
    settings: {
      mode: params.qualityMode,
      duration: Number(params.duration) === 10 ? 10 : 5,
      aspect_ratio: params.aspectRatio || '9:16',
      resolution: params.qualityMode === 'pro' ? '1080p' : '720p',
    },
  };
}

function buildKlingV1Payload(params: {
  canonicalModel: string;
  resolvedImage: string;
  prompt: string;
  negativePrompt: string;
  duration: string;
  aspectRatio: string;
  qualityMode: 'std' | 'pro';
}) {
  const payload: Record<string, any> = {
    model_name: params.canonicalModel,
    image: params.resolvedImage,
    prompt: params.prompt,
    duration: params.duration,
    mode: params.qualityMode,
  };
  if (params.negativePrompt) {
    payload.negative_prompt = params.negativePrompt;
  }
  if (params.aspectRatio) {
    payload.aspect_ratio = params.aspectRatio;
  }
  return payload;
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
    const rawImage = String(body.imageUrl || body.image || '').trim();
    const prompt = String(body.prompt || '').trim();
    const negativePrompt = String(
      body.negativePrompt ||
        body.negative_prompt ||
        'people, person, human model, hands, faces, 2D picture frame, flat photo card, collage, infographic text overlays, watermarks, blurry, distortion, low quality, glitch, deformed'
    ).trim();
    const duration = String(body.duration === 10 || body.duration === '10' ? '10' : '5');
    const aspectRatio = String(body.aspectRatio || body.aspect_ratio || '9:16');
    const qualityMode: 'std' | 'pro' = String(body.mode || 'std').toLowerCase() === 'pro' ? 'pro' : 'std';
    const rawModelName = String(body.modelName || body.model_name || 'kling-4.0-flash').trim();
    const modelMapping = resolveKlingModelMapping(rawModelName);

    let authHeader: string;
    try {
      authHeader = await getKlingAuthHeader(env, modelMapping.isKling4);
    } catch (authErr: any) {
      return new Response(
        JSON.stringify({
          success: false,
          error: authErr?.message || 'Kling AI API key is missing.',
          errorType: 'auth',
          statusCode: 401,
        }),
        { status: 401, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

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
          statusCode: 400,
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
          statusCode: 400,
        }),
        { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    // Resolve image URL if relative
    let resolvedImage = rawImage;
    if (resolvedImage.startsWith('/uploads/')) {
      resolvedImage = `https://www.dbuystore.com${resolvedImage}`;
    }

    const attempts: Array<{ endpoint: string; payload: Record<string, any> }> = [];
    if (modelMapping.isKling4) {
      attempts.push({
        endpoint: modelMapping.primaryEndpoint,
        payload: buildKling4Payload({
          resolvedImage,
          prompt,
          negativePrompt,
          duration,
          aspectRatio,
          qualityMode,
        }),
      });
      if (modelMapping.fallbackEndpoint) {
        attempts.push({
          endpoint: modelMapping.fallbackEndpoint,
          payload: buildKlingV1Payload({
            canonicalModel: modelMapping.canonicalModel,
            resolvedImage,
            prompt,
            negativePrompt,
            duration,
            aspectRatio,
            qualityMode,
          }),
        });
      }
    } else {
      attempts.push({
        endpoint: modelMapping.primaryEndpoint,
        payload: buildKlingV1Payload({
          canonicalModel: modelMapping.canonicalModel,
          resolvedImage,
          prompt,
          negativePrompt,
          duration,
          aspectRatio,
          qualityMode,
        }),
      });
    }

    let lastFailure: {
      statusCode: number;
      statusText: string;
      requestUrl: string;
      responseText: string;
      parsedJson: any;
    } | null = null;

    for (let i = 0; i < attempts.length; i++) {
      const attempt = attempts[i];
      let klingRes: Response;
      try {
        klingRes = await fetch(attempt.endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
          },
          body: JSON.stringify(attempt.payload),
        });
      } catch (netErr: any) {
        lastFailure = {
          statusCode: 0,
          statusText: 'Network Error',
          requestUrl: attempt.endpoint,
          responseText: netErr?.message || 'Failed to connect to Kling AI API.',
          parsedJson: {},
        };
        break;
      }

      const { rawText, parsedJson } = await parseKlingHttpResponse(klingRes);
      const taskData = parsedJson?.data || {};
      const extractedTaskId =
        taskData?.task_id || taskData?.id || parsedJson?.task_id || parsedJson?.id || '';
      const isOkCode =
        parsedJson?.code === 0 || (klingRes.ok && Boolean(extractedTaskId) && parsedJson?.code === undefined);

      if (klingRes.ok && isOkCode && extractedTaskId) {
        return new Response(
          JSON.stringify({
            success: true,
            taskId: extractedTaskId,
            status: taskData.task_status || taskData.status || 'submitted',
            createdAt: taskData.created_at,
            modelUsed: modelMapping.canonicalModel,
            endpointUsed: attempt.endpoint,
            data: taskData,
          }),
          { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }

      lastFailure = {
        statusCode: klingRes.status,
        statusText: klingRes.statusText,
        requestUrl: attempt.endpoint,
        responseText: rawText,
        parsedJson,
      };

      // Only retry secondary endpoint when primary returned 404
      if (klingRes.status !== 404) {
        break;
      }
    }

    const errInfo = formatKlingDetailedError({
      statusCode: lastFailure?.statusCode ?? 500,
      statusText: lastFailure?.statusText ?? '',
      requestUrl: lastFailure?.requestUrl || modelMapping.primaryEndpoint,
      responseText: lastFailure?.responseText ?? '',
      parsedJson: lastFailure?.parsedJson ?? {},
      modelUsed: modelMapping.canonicalModel,
      contextLabel: 'Kling AI Generation Failed',
    });

    const httpStatus =
      lastFailure && lastFailure.statusCode >= 400
        ? lastFailure.statusCode
        : lastFailure?.statusCode === 0
          ? 502
          : 500;

    return new Response(
      JSON.stringify({
        success: false,
        error: errInfo.message,
        errorType: errInfo.errorType,
        statusCode: lastFailure?.statusCode ?? httpStatus,
        requestUrl: lastFailure?.requestUrl || modelMapping.primaryEndpoint,
        responseText: (lastFailure?.responseText || '').slice(0, 800),
        modelUsed: modelMapping.canonicalModel,
        rawResponse: lastFailure?.parsedJson || {},
      }),
      { status: httpStatus, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        success: false,
        error: err?.message || 'Server error initiating Kling AI video task.',
        errorType: 'server',
        statusCode: 500,
      }),
      { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  }
};

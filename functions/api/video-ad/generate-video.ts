const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

const VEO_MODELS_PRIORITY = [
  'veo-2.0-generate-001',
  'veo-3.0-generate-preview',
  'veo-3.0-fast-generate-001',
];

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

interface ParsedUpstreamError {
  status: number;
  errorCode: string;
  message: string;
  requiresBilling: boolean;
}

function parseUpstreamGoogleError(
  httpStatus: number,
  rawBody: string,
  fallbackModel?: string
): ParsedUpstreamError {
  let parsed: any = null;
  try {
    parsed = rawBody ? JSON.parse(rawBody) : null;
  } catch {
    parsed = null;
  }

  const upstreamMsg =
    parsed?.error?.message ||
    parsed?.message ||
    (rawBody ? rawBody.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '') ||
    `Google Veo API returned HTTP ${httpStatus}`;
  const upstreamStatusText = String(parsed?.error?.status || '');
  const numericCode = Number(parsed?.error?.code) || httpStatus || 502;
  const safeStatus =
    numericCode >= 400 && numericCode < 600
      ? numericCode
      : httpStatus >= 400 && httpStatus < 600
      ? httpStatus
      : 502;

  const requiresBilling =
    safeStatus === 403 ||
    safeStatus === 429 ||
    /PERMISSION_DENIED|RESOURCE_EXHAUSTED|billing|paid|quota|not\s+enabled/i.test(
      `${upstreamStatusText} ${upstreamMsg}`
    );

  let errorCode = upstreamStatusText || `HTTP_${safeStatus}`;
  if (/API_KEY_INVALID|invalid api key/i.test(upstreamMsg)) {
    errorCode = 'API_KEY_INVALID';
  } else if (safeStatus === 403) {
    errorCode = 'VEO_BILLING_OR_PERMISSION';
  } else if (safeStatus === 429) {
    errorCode = 'VEO_QUOTA_EXHAUSTED';
  } else if (safeStatus === 404) {
    errorCode = 'VEO_MODEL_NOT_FOUND';
  }

  const modelPrefix = fallbackModel ? `[${fallbackModel}] ` : '';
  return {
    status: safeStatus,
    errorCode,
    message: `${modelPrefix}${upstreamMsg}`.slice(0, 600),
    requiresBilling,
  };
}

function normalizeImageInput(rawBase64?: string, rawMime?: string) {
  if (!rawBase64 || typeof rawBase64 !== 'string') return undefined;
  const clean = rawBase64.includes(',') ? rawBase64.split(',')[1] : rawBase64.trim();
  if (!clean) return undefined;
  const mime =
    rawMime && /^image\/(jpeg|jpg|png|webp)$/i.test(rawMime)
      ? rawMime.toLowerCase().replace('image/jpg', 'image/jpeg')
      : 'image/jpeg';
  return { imageBytes: clean, mimeType: mime };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function startPredictLongRunning(params: {
  apiKey: string;
  model: string;
  prompt: string;
  image?: { imageBytes: string; mimeType: string };
  parameters: Record<string, any>;
}): Promise<{ ok: true; data: any } | { ok: false; httpStatus: number; rawText: string }> {
  const endpoint = `${GEMINI_API_BASE}/models/${encodeURIComponent(params.model)}:predictLongRunning`;
  const instance: Record<string, any> = { prompt: params.prompt };
  if (params.image) {
    instance.image = {
      bytesBase64Encoded: params.image.imageBytes,
      mimeType: params.image.mimeType,
    };
  }

  const payload = {
    instances: [instance],
    parameters: params.parameters,
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': params.apiKey,
      'User-Agent': 'aistudio-build',
    },
    body: JSON.stringify(payload),
  });

  const rawText = await res.text().catch(() => '');
  if (!res.ok) {
    return { ok: false, httpStatus: res.status, rawText };
  }

  let data: any = null;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    return {
      ok: false,
      httpStatus: 502,
      rawText: `Invalid JSON returned from Google Veo (${params.model}): ${rawText.slice(0, 220)}`,
    };
  }

  return { ok: true, data };
}

/**
 * POST /api/video-ad/generate-video
 * Starts an asynchronous Google Veo Image-to-Video generation operation via Gemini REST predictLongRunning.
 */
export async function onRequestPost(context: any) {
  try {
    const env = context.env || {};
    const apiKey = env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY;
    if (!apiKey) {
      return new Response(
        JSON.stringify({
          success: false,
          errorCode: 'MISSING_API_KEY',
          error: 'GEMINI_API_KEY is not configured on the server.',
        }),
        { status: 500, headers: CORS_HEADERS }
      );
    }

    const body = await context.request.json();
    const prompt = String(body?.prompt || '').trim().slice(0, 2200);
    const negativePrompt = String(body?.negativePrompt || '').trim().slice(0, 600);
    const aspectRatio = body?.aspectRatio === '16:9' ? '16:9' : '9:16';
    // Veo supports 6–8s per clip; strictly clamp to avoid invalid duration rejections
    const durationSeconds = Math.max(6, Math.min(8, Math.round(Number(body?.durationSeconds) || 8)));
    const image = normalizeImageInput(body?.imageBase64, body?.imageMimeType);

    if (!prompt) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'A cinematic Veo motion prompt is required.',
        }),
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const preferredModel =
      typeof body?.model === 'string' && /^veo-[\w.-]+$/i.test(body.model.trim())
        ? body.model.trim()
        : null;
    const modelsToTry = preferredModel
      ? [preferredModel, ...VEO_MODELS_PRIORITY.filter((m) => m !== preferredModel)]
      : VEO_MODELS_PRIORITY;

    let opData: any = null;
    let modelUsed = '';
    let lastFailure: ParsedUpstreamError | null = null;

    for (const model of modelsToTry) {
      const paramCandidates: Array<Record<string, any>> = [
        {
          aspectRatio,
          durationSeconds,
          ...(negativePrompt ? { negativePrompt } : {}),
        },
        {
          aspectRatio,
          durationSeconds,
        },
        {
          aspectRatio,
        },
      ];

      let stopAllRetries = false;

      for (let idx = 0; idx < paramCandidates.length; idx++) {
        const parameters = paramCandidates[idx];
        let result = await startPredictLongRunning({
          apiKey,
          model,
          prompt,
          image,
          parameters,
        });

        // Retry once after 2 seconds on transient 502/503 gateway errors
        if (result.ok === false) {
          if (result.httpStatus === 502 || result.httpStatus === 503) {
            await sleep(2000);
            result = await startPredictLongRunning({
              apiKey,
              model,
              prompt,
              image,
              parameters,
            });
          }
        }

        if (result.ok && result.data?.name) {
          opData = result.data;
          modelUsed = model;
          break;
        }

        if (result.ok === false) {
          lastFailure = parseUpstreamGoogleError(result.httpStatus, result.rawText, model);
          // Auth/Billing/Quota errors should surface immediately with exact upstream message
          if (
            lastFailure.status === 401 ||
            lastFailure.status === 403 ||
            lastFailure.status === 429
          ) {
            stopAllRetries = true;
            break;
          }
          // Model not found / gateway unavailable -> advance directly to next fallback model
          if (
            lastFailure.status === 404 ||
            lastFailure.status === 502 ||
            lastFailure.status === 503
          ) {
            break;
          }
          // Otherwise (e.g. 400 parameter mismatch), try next simpler parameter candidate
        } else {
          lastFailure = {
            status: 502,
            errorCode: 'MISSING_OPERATION_NAME',
            message: `[${model}] Google Veo did not return an operation name.`,
            requiresBilling: false,
          };
        }
      }

      if (opData || stopAllRetries) break;
    }

    if (!opData || !opData.name) {
      const failure = lastFailure || {
        status: 502,
        errorCode: 'VEO_GENERATION_ERROR',
        message: 'Google Veo failed to start video generation.',
        requiresBilling: false,
      };
      return new Response(
        JSON.stringify({
          success: false,
          errorCode: failure.errorCode,
          upstreamStatus: failure.status,
          requiresBilling: failure.requiresBilling,
          error: failure.message,
        }),
        { status: failure.status, headers: CORS_HEADERS }
      );
    }

    const done = Boolean(opData.done);
    const opName = String(opData.name);
    const firstVideo = extractFirstVideoFromOperation(opData);

    return new Response(
      JSON.stringify({
        success: true,
        mode: 'google-veo',
        modelUsed,
        status: done ? 'completed' : 'processing',
        operationName: opName,
        mimeType: firstVideo?.mimeType || 'video/mp4',
        downloadUrl: done
          ? `/api/video-ad/generate-video?operationName=${encodeURIComponent(opName)}&download=1`
          : undefined,
      }),
      { status: done ? 200 : 202, headers: CORS_HEADERS }
    );
  } catch (err: any) {
    console.error('[CF-VEO-START] Error:', err);
    const msg = String(err?.message || err || 'Unexpected server error starting Google Veo.');
    return new Response(
      JSON.stringify({
        success: false,
        errorCode: 'VEO_INTERNAL_ERROR',
        requiresBilling: false,
        error: msg,
      }),
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

function extractFirstVideoFromOperation(opData: any): {
  uri?: string;
  videoBytes?: string;
  mimeType: string;
} | null {
  const sampleVideo =
    opData?.response?.generateVideoResponse?.generatedSamples?.[0]?.video ||
    opData?.response?.generatedVideos?.[0]?.video ||
    opData?.response?.videos?.[0] ||
    null;

  if (!sampleVideo) return null;
  const uri = sampleVideo.uri || sampleVideo.gcsUri || undefined;
  const videoBytes =
    sampleVideo.encodedVideo || sampleVideo.videoBytes || sampleVideo.bytesBase64Encoded || undefined;
  const mimeType = sampleVideo.encoding || sampleVideo.mimeType || 'video/mp4';

  if (!uri && !videoBytes) return null;
  return { uri, videoBytes, mimeType };
}

/**
 * GET /api/video-ad/generate-video?operationName=...(&download=1)
 * Polls Google Veo operation status OR streams the finished MP4 clip server-side.
 */
export async function onRequestGet(context: any) {
  try {
    const env = context.env || {};
    const apiKey = env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY;
    if (!apiKey) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'GEMINI_API_KEY is not configured on the server.',
        }),
        { status: 500, headers: CORS_HEADERS }
      );
    }

    const url = new URL(context.request.url);
    const operationName = (url.searchParams.get('operationName') || '').trim();
    const shouldDownload = url.searchParams.get('download') === '1';

    if (
      !operationName ||
      operationName.includes('..') ||
      (!operationName.includes('/operations/') && !operationName.startsWith('operations/'))
    ) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Valid Veo operationName query parameter is required.',
        }),
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const cleanOpPath = operationName.replace(/^\/+/, '');
    const pollRes = await fetch(`${GEMINI_API_BASE}/${cleanOpPath}`, {
      method: 'GET',
      headers: {
        'x-goog-api-key': apiKey,
        'User-Agent': 'aistudio-build',
      },
    });

    const pollRaw = await pollRes.text().catch(() => '');
    if (!pollRes.ok) {
      const parsedErr = parseUpstreamGoogleError(pollRes.status, pollRaw);
      return new Response(
        JSON.stringify({
          success: false,
          status: 'failed',
          errorCode: parsedErr.errorCode,
          requiresBilling: parsedErr.requiresBilling,
          error: parsedErr.message,
        }),
        { status: parsedErr.status, headers: CORS_HEADERS }
      );
    }

    let opData: any = {};
    try {
      opData = pollRaw ? JSON.parse(pollRaw) : {};
    } catch {
      return new Response(
        JSON.stringify({
          success: false,
          status: 'failed',
          error: `Google Veo poll returned invalid JSON: ${pollRaw.slice(0, 220)}`,
        }),
        { status: 502, headers: CORS_HEADERS }
      );
    }

    if (opData.error) {
      const errCode = Number(opData.error?.code);
      const safeStatus = errCode >= 400 && errCode < 600 ? errCode : 502;
      const errMsg =
        opData.error?.message ||
        JSON.stringify(opData.error) ||
        'Google Veo generation operation failed.';
      return new Response(
        JSON.stringify({
          success: false,
          status: 'failed',
          error: errMsg,
        }),
        { status: safeStatus, headers: CORS_HEADERS }
      );
    }

    if (!opData.done) {
      return new Response(
        JSON.stringify({
          success: true,
          mode: 'google-veo',
          status: 'processing',
          operationName,
          metadata: opData.metadata || null,
        }),
        { status: 200, headers: CORS_HEADERS }
      );
    }

    const firstVideo = extractFirstVideoFromOperation(opData);

    if (!firstVideo) {
      const raiReasons = (
        opData?.response?.generateVideoResponse?.raiMediaFilteredReasons ||
        opData?.response?.raiMediaFilteredReasons ||
        []
      ).join('; ');
      return new Response(
        JSON.stringify({
          success: false,
          status: 'failed',
          error: raiReasons
            ? `Veo filtered the generated video: ${raiReasons}`
            : 'Veo completed without returning a video clip.',
        }),
        { status: 422, headers: CORS_HEADERS }
      );
    }

    if (!shouldDownload) {
      return new Response(
        JSON.stringify({
          success: true,
          mode: 'google-veo',
          status: 'completed',
          operationName,
          mimeType: firstVideo.mimeType || 'video/mp4',
          downloadUrl: `/api/video-ad/generate-video?operationName=${encodeURIComponent(operationName)}&download=1`,
        }),
        { status: 200, headers: CORS_HEADERS }
      );
    }

    // Stream video bytes directly to browser (keeping GEMINI_API_KEY server-side)
    const mimeType = firstVideo.mimeType || 'video/mp4';

    if (firstVideo.videoBytes) {
      const binaryStr = atob(firstVideo.videoBytes);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }
      return new Response(bytes, {
        status: 200,
        headers: {
          'Content-Type': mimeType,
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
        },
      });
    }

    // Download from Veo URI using server-side API key header
    const videoRes = await fetch(firstVideo.uri!, {
      headers: {
        'x-goog-api-key': apiKey,
      },
      redirect: 'follow',
    });

    if (!videoRes.ok) {
      const dlErrRaw = await videoRes.text().catch(() => '');
      const parsedDlErr = parseUpstreamGoogleError(videoRes.status, dlErrRaw);
      return new Response(
        JSON.stringify({
          success: false,
          error: `Failed to download generated Veo video clip: ${parsedDlErr.message}`,
        }),
        { status: parsedDlErr.status, headers: CORS_HEADERS }
      );
    }

    const arrayBuf = await videoRes.arrayBuffer();
    if (!arrayBuf || arrayBuf.byteLength < 1024) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Downloaded Google Veo video stream was empty or truncated.',
        }),
        { status: 502, headers: CORS_HEADERS }
      );
    }

    const respType = videoRes.headers.get('content-type') || mimeType;
    if (respType.includes('application/json') || respType.includes('text/')) {
      return new Response(
        JSON.stringify({
          success: false,
          error: `Google Veo download returned unexpected content type (${respType}).`,
        }),
        { status: 502, headers: CORS_HEADERS }
      );
    }

    return new Response(arrayBuf, {
      status: 200,
      headers: {
        'Content-Type': respType,
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (err: any) {
    console.error('[CF-VEO-POLL] Error:', err);
    const msg = String(err?.message || err || 'Unexpected server error polling Google Veo.');
    return new Response(
      JSON.stringify({
        success: false,
        errorCode: 'VEO_POLL_ERROR',
        requiresBilling: false,
        error: msg,
      }),
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

/**
 * functions/api/admin/kling-status.ts
 *
 * Cloudflare Pages Function endpoint: GET/POST /api/admin/kling-status
 * Polls the real-time status of an Image-to-Video generation task on Kling AI
 * across both Kling 4.0 (/tasks?task_ids=..., /image-to-video/...) and Kling v3 (/v1/videos/image2video/...).
 */

import {
  formatKlingDetailedError,
  getKlingAuthHeader,
  KLING_API_BASE,
  KLING_API_ORIGIN,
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
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Slug',
  'Cache-Control': 'no-cache, no-store, must-revalidate',
};

function extractTaskRecord(parsedJson: any): any {
  const d = parsedJson?.data;
  if (Array.isArray(d)) return d[0] || {};
  if (Array.isArray(d?.tasks)) return d.tasks[0] || {};
  if (Array.isArray(d?.items)) return d.items[0] || {};
  if (Array.isArray(parsedJson?.tasks)) return parsedJson.tasks[0] || {};
  return d || {};
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (request.method !== 'GET' && request.method !== 'POST') {
    return new Response(
      JSON.stringify({ success: false, error: 'Method not allowed. Use GET or POST.' }),
      { status: 405, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  }

  try {
    let taskId = '';
    let rawModelName = '';
    if (request.method === 'GET') {
      const url = new URL(request.url);
      taskId = url.searchParams.get('taskId') || url.searchParams.get('task_id') || '';
      rawModelName = url.searchParams.get('modelName') || url.searchParams.get('model_name') || '';
    } else {
      const body = (await request.json().catch(() => ({}))) as any;
      taskId = body.taskId || body.task_id || '';
      rawModelName = body.modelName || body.model_name || '';
    }

    taskId = taskId.trim();
    if (!taskId) {
      return new Response(
        JSON.stringify({ success: false, error: 'Task ID (taskId) is required to check status.', statusCode: 400 }),
        { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    const mapping = resolveKlingModelMapping(rawModelName || 'kling-4.0-flash');

    let authHeader: string;
    try {
      authHeader = await getKlingAuthHeader(env, mapping.isKling4);
    } catch (authErr: any) {
      return new Response(
        JSON.stringify({
          success: false,
          error: authErr?.message || 'Kling AI credentials missing.',
          errorType: 'auth',
          statusCode: 401,
        }),
        { status: 401, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }
    const encodedId = encodeURIComponent(taskId);

    const endpointsToTry = Array.from(
      new Set(
        mapping.isKling4
          ? [
              `${KLING_API_ORIGIN}/tasks?task_ids=${encodedId}`,
              `${KLING_API_ORIGIN}/image-to-video/${mapping.canonicalModel}/${encodedId}`,
              `${KLING_API_ORIGIN}/image-to-video/kling-4.0-flash/${encodedId}`,
              `${KLING_API_ORIGIN}/image-to-video/kling-4.0/${encodedId}`,
              `${KLING_API_BASE}/videos/image2video/${encodedId}`,
            ]
          : [
              `${KLING_API_BASE}/videos/image2video/${encodedId}`,
              `${KLING_API_ORIGIN}/tasks?task_ids=${encodedId}`,
            ]
      )
    );

    let lastResp: Response | null = null;
    let lastUrl = endpointsToTry[0];
    let lastText = '';
    let lastJson: any = {};

    for (const ep of endpointsToTry) {
      let resp: Response;
      try {
        resp = await fetch(ep, {
          method: 'GET',
          headers: { Authorization: authHeader },
        });
      } catch (netErr: any) {
        lastResp = null;
        lastUrl = ep;
        lastText = netErr?.message || 'Network error querying Kling AI status.';
        lastJson = {};
        break;
      }

      const { rawText, parsedJson } = await parseKlingHttpResponse(resp);
      const record = extractTaskRecord(parsedJson);
      const hasTaskPayload = Boolean(record?.task_id || record?.id || record?.task_status || record?.status);
      const isSuccess =
        resp.ok && (parsedJson?.code === 0 || (parsedJson?.code === undefined && hasTaskPayload));

      if (isSuccess) {
        lastResp = resp;
        lastUrl = ep;
        lastText = rawText;
        lastJson = parsedJson;
        break;
      }

      lastResp = resp;
      lastUrl = ep;
      lastText = rawText;
      lastJson = parsedJson;

      if (resp.status === 401 || resp.status === 403 || resp.status === 402 || resp.status === 429) {
        break;
      }
    }

    const record = extractTaskRecord(lastJson);
    const hasTaskPayload = Boolean(record?.task_id || record?.id || record?.task_status || record?.status);
    const isOverallSuccess =
      Boolean(lastResp?.ok) &&
      (lastJson?.code === 0 || (lastJson?.code === undefined && hasTaskPayload));

    if (!lastResp || !isOverallSuccess) {
      const errInfo = formatKlingDetailedError({
        statusCode: lastResp?.status ?? 0,
        statusText: lastResp?.statusText ?? 'Network Error',
        requestUrl: lastUrl,
        responseText: lastText,
        parsedJson: lastJson,
        modelUsed: mapping.canonicalModel,
        contextLabel: 'Kling AI Status Error',
      });

      const httpStatus = lastResp && lastResp.status >= 400 ? lastResp.status : lastResp ? 500 : 502;
      return new Response(
        JSON.stringify({
          success: false,
          error: errInfo.message,
          errorType: errInfo.errorType,
          statusCode: lastResp?.status ?? 0,
          requestUrl: lastUrl,
          responseText: lastText.slice(0, 800),
          rawResponse: lastJson,
        }),
        { status: httpStatus, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    const rawTaskStatus = String(record.task_status || record.status || 'submitted').toLowerCase();
    const taskStatus = rawTaskStatus === 'succeeded' ? 'succeed' : rawTaskStatus;
    const taskStatusMsg = record.task_status_msg || record.status_msg || record.fail_reason || '';

    let videoUrl = '';
    let videoDuration = '';
    let videoId = '';

    if (taskStatus === 'succeed') {
      const videos = record.task_result?.videos || record.result?.videos || record.outputs;
      if (Array.isArray(videos) && videos.length > 0) {
        videoUrl = videos[0]?.url || videos[0]?.video_url || '';
        videoDuration = String(videos[0]?.duration || '');
        videoId = String(videos[0]?.id || '');
      } else if (record.video_url || record.result?.video_url) {
        videoUrl = record.video_url || record.result?.video_url || '';
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        taskId: record.task_id || record.id || taskId,
        status: taskStatus,
        statusMsg: taskStatusMsg,
        videoUrl,
        videoDuration,
        videoId,
        createdAt: record.created_at,
        updatedAt: record.updated_at,
        data: record,
      }),
      { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        success: false,
        error: err?.message || 'Server error checking Kling AI task status.',
        errorType: 'server',
        statusCode: 500,
      }),
      { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  }
};

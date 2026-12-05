/**
 * functions/api/admin/kling-status.ts
 *
 * Cloudflare Pages Function endpoint: GET/POST /api/admin/kling-status
 * Polls the real-time status of an Image-to-Video generation task on Kling AI.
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
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Slug',
  'Cache-Control': 'no-cache, no-store, must-revalidate',
};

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
    let authHeader: string;
    try {
      authHeader = await getKlingAuthHeader(env);
    } catch (authErr: any) {
      return new Response(
        JSON.stringify({
          success: false,
          error: authErr?.message || 'Kling AI credentials missing.',
          errorType: 'auth',
        }),
        { status: 401, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    let taskId = '';
    let modelName = '';
    if (request.method === 'GET') {
      const url = new URL(request.url);
      taskId = url.searchParams.get('taskId') || url.searchParams.get('task_id') || '';
      modelName = url.searchParams.get('modelName') || url.searchParams.get('model_name') || '';
    } else {
      const body = (await request.json().catch(() => ({}))) as any;
      taskId = body.taskId || body.task_id || '';
      modelName = body.modelName || body.model_name || '';
    }

    taskId = taskId.trim();
    if (!taskId) {
      return new Response(
        JSON.stringify({ success: false, error: 'Task ID (taskId) is required to check status.' }),
        { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    const endpointsToTry = [
      modelName ? `${KLING_API_BASE}/image-to-video/${modelName}/${encodeURIComponent(taskId)}` : null,
      `${KLING_API_BASE}/image-to-video/kling-4.0-flash/${encodeURIComponent(taskId)}`,
      `${KLING_API_BASE}/image-to-video/kling-4.0/${encodeURIComponent(taskId)}`,
      `${KLING_API_BASE}/videos/image2video/${encodeURIComponent(taskId)}`,
    ].filter(Boolean) as string[];

    let klingRes: Response | null = null;
    let resJson: any = null;

    for (const ep of endpointsToTry) {
      const resp = await fetch(ep, {
        method: 'GET',
        headers: { Authorization: authHeader },
      });
      const data = (await resp.json().catch(() => ({}))) as any;
      if (resp.ok && data?.code === 0) {
        klingRes = resp;
        resJson = data;
        break;
      }
      if (resp.status === 401 || resp.status === 403 || resp.status === 402) {
        klingRes = resp;
        resJson = data;
        break;
      }
      if (!klingRes) {
        klingRes = resp;
        resJson = data;
      }
    }

    if (!klingRes || !klingRes.ok || resJson?.code !== 0) {
      const msg = resJson?.message || resJson?.msg || 'Failed to query task status from Kling AI.';
      return new Response(
        JSON.stringify({
          success: false,
          error: `Kling AI Status Error (${klingRes?.status || 500}): ${msg}`,
          rawResponse: resJson,
        }),
        { status: klingRes && klingRes.status >= 400 ? klingRes.status : 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    const data = resJson.data || {};
    const taskStatus = String(data.task_status || 'submitted').toLowerCase();
    const taskStatusMsg = data.task_status_msg || '';

    let videoUrl = '';
    let videoDuration = '';
    let videoId = '';

    if (taskStatus === 'succeed') {
      const videos = data.task_result?.videos;
      if (Array.isArray(videos) && videos.length > 0) {
        videoUrl = videos[0]?.url || '';
        videoDuration = videos[0]?.duration || '';
        videoId = videos[0]?.id || '';
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        taskId: data.task_id || taskId,
        status: taskStatus, // 'submitted' | 'processing' | 'succeed' | 'failed'
        statusMsg: taskStatusMsg,
        videoUrl,
        videoDuration,
        videoId,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
        data,
      }),
      { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        success: false,
        error: err?.message || 'Server error checking Kling AI task status.',
      }),
      { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  }
};

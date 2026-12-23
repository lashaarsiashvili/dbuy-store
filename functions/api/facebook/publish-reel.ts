const DEFAULT_FB_PAGE_ID = '215073415343195';

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
};

function isTokenExpiredError(err: any): boolean {
  return Boolean(err && (err.code === 190 || err.error_subcode === 463 || err.error_subcode === 467));
}

function isPermissionError(err: any): boolean {
  if (!err) return false;
  const code = Number(err.code);
  const msg = String(err.message || err.error_user_msg || '').toLowerCase();
  return (
    code === 10 ||
    code === 200 ||
    code === 294 ||
    msg.includes('permission') ||
    msg.includes('pages_manage_posts') ||
    msg.includes('pages_read_engagement') ||
    msg.includes('not authorized')
  );
}

function isAllowedFacebookUploadUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    return (
      host === 'facebook.com' ||
      host.endsWith('.facebook.com') ||
      host === 'meta.com' ||
      host.endsWith('.meta.com') ||
      host.endsWith('.fbcdn.net')
    );
  } catch {
    return false;
  }
}

function isPrivateOrBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h === '0.0.0.0' || h === '::1' || h === '::' || h.endsWith('.local') || h.endsWith('.internal')) {
    return true;
  }
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) {
    return true;
  }
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) {
    return true;
  }
  if (/^(fc|fd)[0-9a-f]{2}:/i.test(h) || /^fe80:/i.test(h)) {
    return true;
  }
  return false;
}

function validatePublicReelVideoUrl(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;
  let resolved = trimmed;
  if (trimmed.startsWith('/')) {
    resolved = `https://www.dbuystore.com${trimmed}`;
  } else if (trimmed.startsWith('https://dbuystore.com/')) {
    resolved = trimmed.replace('https://dbuystore.com/', 'https://www.dbuystore.com/');
  }
  try {
    const u = new URL(resolved);
    if (u.protocol !== 'https:') return null;
    if (isPrivateOrBlockedHostname(u.hostname)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function decodeBase64ToBytes(base64Str: string): Uint8Array {
  const clean = base64Str.replace(/^data:[^;]+;base64,/, '').trim();
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function resolveFacebookPageCredentials(passedToken: string, passedPageId: string, env: any = {}) {
  const customToken = (passedToken || '').trim();
  const envToken = (env.FACEBOOK_PAGE_ACCESS_TOKEN || env.FACEBOOK_ACCESS_TOKEN || '').trim();
  let token = customToken || envToken;
  let targetPageId = (passedPageId && passedPageId !== 'me')
    ? passedPageId
    : (env.FACEBOOK_PAGE_ID || DEFAULT_FB_PAGE_ID);

  if (token) {
    try {
      const accRes = await fetch(`https://graph.facebook.com/v20.0/me/accounts?access_token=${encodeURIComponent(token)}`);
      if (accRes.ok) {
        const accData: any = await accRes.json();
        const page = accData?.data?.find((p: any) => p.id === targetPageId) || accData?.data?.[0];
        if (page?.access_token) {
          token = page.access_token;
          if (!passedPageId || passedPageId === 'me') {
            targetPageId = page.id || DEFAULT_FB_PAGE_ID;
          }
        }
      } else {
        const errData: any = await accRes.json().catch(() => ({}));
        if (errData?.error?.code === 190 && customToken && envToken && customToken !== envToken) {
          token = envToken;
        }
      }
    } catch {
      // Proceed with provided token and targetPageId
    }
  }

  return { token, targetPageId, envToken };
}

export async function onRequestPost(context: any) {
  try {
    const req: Request = context.request;
    const env = context.env || {};
    const contentType = (req.headers.get('content-type') || '').toLowerCase();

    let passedToken = '';
    let passedPageId = '';
    let description = '';
    let rawVideoUrl = '';
    let videoBytes: Uint8Array | null = null;

    if (contentType.includes('application/json')) {
      const body: any = await req.json().catch(() => ({}));
      passedToken = String(body.pageAccessToken || body.accessToken || '').trim();
      passedPageId = String(body.pageId || '').trim();
      description = String(body.description || body.message || body.caption || '');
      rawVideoUrl = String(body.videoUrl || body.fileUrl || body.video_url || '').trim();
      if (typeof body.videoBase64 === 'string' && body.videoBase64.trim()) {
        videoBytes = decodeBase64ToBytes(body.videoBase64);
      }
    } else {
      const url = new URL(req.url);
      passedToken = String(req.headers.get('x-fb-access-token') || url.searchParams.get('accessToken') || '').trim();
      passedPageId = String(req.headers.get('x-fb-page-id') || url.searchParams.get('pageId') || '').trim();
      rawVideoUrl = String(req.headers.get('x-fb-video-url') || '').trim();
      const rawDesc = String(req.headers.get('x-fb-description') || '');
      try {
        description = decodeURIComponent(rawDesc);
      } catch {
        description = rawDesc;
      }
      const ab = await req.arrayBuffer();
      if (ab.byteLength > 0) {
        videoBytes = new Uint8Array(ab);
      }
    }

    description = description.trim().slice(0, 2200);

    let { token, targetPageId, envToken } = await resolveFacebookPageCredentials(passedToken, passedPageId, env);

    if (!token) {
      return new Response(
        JSON.stringify({
          success: false,
          step: 'start',
          errorType: 'auth_expired',
          requiresReconnect: true,
          expired: true,
          error: 'Facebook Page Access Token is missing or expired. Please reconnect @Dbuystore.',
        }),
        { status: 401, headers: CORS_HEADERS }
      );
    }

    if (!targetPageId || !/^\d+$/.test(targetPageId)) {
      return new Response(
        JSON.stringify({
          success: false,
          step: 'start',
          errorType: 'validation',
          error: 'A valid numeric Facebook Page ID is required to publish a Reel.',
        }),
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const hasVideoBytes = Boolean(videoBytes && videoBytes.byteLength > 0);
    const safePublicVideoUrl = !hasVideoBytes && rawVideoUrl ? validatePublicReelVideoUrl(rawVideoUrl) : null;

    if (!hasVideoBytes && !safePublicVideoUrl) {
      return new Response(
        JSON.stringify({
          success: false,
          step: 'validation',
          errorType: 'validation',
          error: rawVideoUrl
            ? 'Please provide a valid public HTTPS MP4 video URL.'
            : 'Please upload or generate a 9:16 MP4 video before publishing your Reel.',
        }),
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const mapErr = (step: 'start' | 'upload' | 'finish', errObj: any, status: number, fallback: string) => {
      const expired = isTokenExpiredError(errObj);
      const permission = !expired && isPermissionError(errObj);
      const baseMsg = errObj?.error_user_msg || errObj?.message || fallback;
      return {
        status: expired ? 401 : permission ? 403 : (status >= 400 ? status : 400),
        payload: {
          success: false,
          step,
          errorType: expired ? 'auth_expired' : permission ? 'permission' : step === 'upload' ? 'upload' : 'graph_error',
          requiresReconnect: expired || permission,
          expired,
          error: expired
            ? 'Facebook Page Access Token has expired. Please reconnect or paste a fresh token.'
            : permission
            ? `Missing Facebook permissions (${baseMsg}). Ensure your Page Access Token includes pages_manage_posts and pages_read_engagement.`
            : step === 'upload'
            ? `Reel video upload failed: ${baseMsg}`
            : baseMsg,
          error_code: errObj?.code,
          error_subcode: errObj?.error_subcode,
          details: errObj,
          targetPageId,
        },
      };
    };

    const reelsEndpoint = `https://graph.facebook.com/v20.0/${encodeURIComponent(targetPageId)}/video_reels`;

    // Step 1: start
    const startSession = async (activeToken: string) => {
      const r = await fetch(reelsEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ upload_phase: 'start', access_token: activeToken }),
      });
      const d: any = await r.json().catch(() => ({}));
      return { r, d };
    };

    let { r: startRes, d: startData } = await startSession(token);
    if (!startRes.ok && isTokenExpiredError(startData?.error) && envToken && envToken !== token) {
      token = envToken;
      ({ r: startRes, d: startData } = await startSession(token));
    }

    if (!startRes.ok || !startData?.video_id || !startData?.upload_url) {
      const mapped = mapErr('start', startData?.error, startRes.status, 'Failed to initialize Reel upload session.');
      return new Response(JSON.stringify(mapped.payload), { status: mapped.status, headers: CORS_HEADERS });
    }

    const videoId = String(startData.video_id);
    const uploadUrl = String(startData.upload_url);

    if (!isAllowedFacebookUploadUrl(uploadUrl)) {
      return new Response(
        JSON.stringify({
          success: false,
          step: 'upload',
          errorType: 'upload',
          error: 'Facebook returned an unexpected upload endpoint URL.',
          targetPageId,
        }),
        { status: 502, headers: CORS_HEADERS }
      );
    }

    // Step 2: upload binary bytes or file_url
    const uploadRes = hasVideoBytes && videoBytes
      ? await fetch(uploadUrl, {
          method: 'POST',
          headers: {
            Authorization: `OAuth ${token}`,
            offset: '0',
            file_size: String(videoBytes.byteLength),
            'Content-Type': 'application/octet-stream',
          },
          body: videoBytes,
        })
      : await fetch(uploadUrl, {
          method: 'POST',
          headers: {
            Authorization: `OAuth ${token}`,
            file_url: safePublicVideoUrl as string,
          },
        });

    const uploadData: any = await uploadRes.json().catch(() => ({}));
    if (!uploadRes.ok || uploadData?.error || uploadData?.success === false) {
      const mapped = mapErr(
        'upload',
        uploadData?.error || { message: uploadData?.debug_info?.message || `HTTP ${uploadRes.status}` },
        uploadRes.status,
        'Facebook rejected the Reel MP4 video file during upload.'
      );
      return new Response(JSON.stringify({ ...mapped.payload, videoId }), {
        status: mapped.status,
        headers: CORS_HEADERS,
      });
    }

    // Step 3: finish & publish
    const finishRes = await fetch(reelsEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        video_id: videoId,
        upload_phase: 'finish',
        video_state: 'PUBLISHED',
        description,
        access_token: token,
      }),
    });
    const finishData: any = await finishRes.json().catch(() => ({}));

    if (!finishRes.ok || finishData?.error || finishData?.success === false) {
      const mapped = mapErr('finish', finishData?.error, finishRes.status, 'Failed to finalize and publish Reel.');
      return new Response(JSON.stringify({ ...mapped.payload, videoId }), {
        status: mapped.status,
        headers: CORS_HEADERS,
      });
    }

    const postId = String(finishData?.post_id || finishData?.id || videoId);
    const reelUrl = `https://www.facebook.com/reel/${encodeURIComponent(videoId)}`;

    return new Response(
      JSON.stringify({
        success: true,
        step: 'finish',
        status: 'PUBLISHED',
        videoId,
        reelId: videoId,
        postId,
        reelUrl,
        targetPageId,
        message: 'Facebook Reel published successfully!',
      }),
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        success: false,
        step: 'upload',
        errorType: 'upload',
        error: err?.message || 'Unexpected error publishing Facebook Reel.',
      }),
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 200,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-FB-Page-Id, X-FB-Access-Token, X-FB-Description, X-FB-Video-Url, X-FB-File-Name',
    },
  });
}

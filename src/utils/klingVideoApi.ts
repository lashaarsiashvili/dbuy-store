/**
 * /src/utils/klingVideoApi.ts
 *
 * Client API utility for Kling AI Video Generation in DBuy Store Admin Panel.
 * Proxies calls securely through /api/admin/kling-generate, /api/admin/kling-status,
 * and /api/admin/kling-save-r2.
 *
 * CRITICAL RULE: Never hardcodes API keys in client-side code.
 * CRITICAL RULE: Never mutates or alters any product records in Cloudflare D1/R2.
 */

import { Product } from '../types';

export type KlingTaskStatus = 'submitted' | 'processing' | 'succeed' | 'failed';

export interface KlingGenerateParams {
  imageUrl: string;
  prompt: string;
  negativePrompt?: string;
  duration: '5' | '10';
  aspectRatio: '9:16' | '16:9' | '1:1';
  mode: 'std' | 'pro';
  modelName?: string;
  productTitle?: string;
}

export interface KlingTaskResult {
  success: boolean;
  taskId: string;
  status: KlingTaskStatus;
  statusMsg?: string;
  videoUrl?: string;
  videoDuration?: string;
  videoId?: string;
  createdAt?: number;
  updatedAt?: number;
  error?: string;
  errorType?: 'auth' | 'credit' | 'safety' | 'validation' | 'general' | 'server';
}

export interface KlingSaveR2Result {
  success: boolean;
  url: string;
  key?: string;
  fileName?: string;
  sizeBytes?: number;
  error?: string;
}

export interface KlingPromptPreset {
  id: string;
  name: string;
  nameKa: string;
  description: string;
  promptBuilder: (title: string, category?: string) => string;
}

export const KLING_PROMPT_PRESETS: KlingPromptPreset[] = [
  {
    id: 'studio_360',
    name: '360° Studio Orbit & Dynamic Rim Light',
    nameKa: '360° სტუდიური ორბიტა & განათება',
    description: 'Smooth luxury 360-degree camera orbit on an obsidian reflective pedestal with dynamic neon cyan and warm gold rim lighting.',
    promptBuilder: (title) =>
      `Smooth 360-degree commercial studio camera orbit around ${title}, dramatic cyan and warm amber rim lighting, sleek obsidian reflective podium, floating micro light bokeh, photorealistic luxury advertisement, ultra crisp motion.`,
  },
  {
    id: 'slow_zoom_shimmer',
    name: 'Macro Push-In & Shimmer Reveal',
    nameKa: 'მაკრო მოახლოება & სიკაშკაშე',
    description: 'Cinematic slow push-in zoom highlighting premium textures, materials, and fine details with light sweep.',
    promptBuilder: (title) =>
      `Cinematic slow push-in zoom focusing on fine textures and engineering details of ${title}, shimmering light sweep across surfaces, warm atmospheric illumination, ultra-sharp 4K commercial fidelity.`,
  },
  {
    id: 'floating_levitation',
    name: 'Weightless Kinetic Levitation',
    nameKa: 'უწონადობის კინეტიკური ლევიტაცია',
    description: 'Product floats gracefully in air with subtle tilt, rotating gently with soft atmospheric particle beams.',
    promptBuilder: (title) =>
      `Weightless kinetic levitation as ${title} floats gracefully in mid-air with elegant smooth tilt, soft diffused studio light, subtle floating dust particle beams, premium minimalist tech aesthetic.`,
  },
  {
    id: 'lifestyle_unveil',
    name: 'Lifestyle Environment & Morning Sunlight',
    nameKa: 'ლაიფსტაილი & დილის მზის სინათლე',
    description: 'Natural aesthetic camera movement in a high-end Scandinavian interior with warm directional sunlight.',
    promptBuilder: (title) =>
      `Cinematic camera slide revealing ${title} resting on a modern travertine table, warm morning sunlight casting soft geometric shadows, high-end architectural interior, elegant editorial film look.`,
  },
  {
    id: 'cyber_dynamic',
    name: 'High-Energy Tech & Speed Flare',
    nameKa: 'დინამიური კიბერ ტექ & სინათლის აფეთქება',
    description: 'High-impact motion with fast camera swoop, glowing accents, and futuristic commercial speed lines.',
    promptBuilder: (title) =>
      `High-energy commercial camera swoop around ${title}, crisp electric cyan and magenta speed flare, dark matte studio floor, sleek physical motion, commercial grade product video.`,
  },
];

export function generateDefaultKlingPrompt(product?: Product | null): string {
  const title = (product?.title || 'the featured product').trim();
  const category = (product?.category || '').trim();
  const catDesc = category ? ` (${category})` : '';
  return `Smooth 360-degree commercial studio camera orbit around ${title}${catDesc}, dramatic cyan and warm amber rim lighting, sleek dark reflective surface, subtle floating bokeh particles, photorealistic commercial film, sharp product focus.`;
}

function getAdminHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  if (typeof window !== 'undefined') {
    const slug = localStorage.getItem('dbuy_admin_secret_slug') || 'lasha-admin-x98';
    if (slug) {
      headers['X-Admin-Slug'] = slug;
    }
  }
  return headers;
}

/**
 * Initiates an Image-to-Video generation task on Kling AI via the server proxy.
 */
export async function initiateKlingVideo(
  params: KlingGenerateParams
): Promise<{ success: boolean; taskId?: string; status?: KlingTaskStatus; error?: string; errorType?: string }> {
  try {
    const res = await fetch('/api/admin/kling-generate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAdminHeaders(),
      },
      body: JSON.stringify(params),
    });

    const data = (await res.json().catch(() => ({}))) as any;

    if (!res.ok || !data.success) {
      return {
        success: false,
        error: data.error || `Kling AI request failed with HTTP ${res.status}`,
        errorType: data.errorType || (res.status === 401 ? 'auth' : 'general'),
      };
    }

    return {
      success: true,
      taskId: data.taskId,
      status: data.status || 'submitted',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Network error connecting to Kling AI proxy.',
      errorType: 'server',
    };
  }
}

/**
 * Checks the status of an ongoing Kling AI video generation task.
 */
export async function checkKlingTaskStatus(taskId: string, modelName?: string): Promise<KlingTaskResult> {
  try {
    let url = `/api/admin/kling-status?taskId=${encodeURIComponent(taskId)}`;
    if (modelName) {
      url += `&modelName=${encodeURIComponent(modelName)}`;
    }
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'Cache-Control': 'no-cache',
        ...getAdminHeaders(),
      },
    });

    const data = (await res.json().catch(() => ({}))) as any;

    if (!res.ok || !data.success) {
      return {
        success: false,
        taskId,
        status: 'failed',
        error: data.error || `Kling status check failed with HTTP ${res.status}`,
        errorType: data.errorType || 'general',
      };
    }

    return {
      success: true,
      taskId: data.taskId || taskId,
      status: (data.status || 'submitted') as KlingTaskStatus,
      statusMsg: data.statusMsg,
      videoUrl: data.videoUrl,
      videoDuration: data.videoDuration,
      videoId: data.videoId,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    };
  } catch (err: any) {
    return {
      success: false,
      taskId,
      status: 'failed',
      error: err?.message || 'Failed to poll Kling AI task status.',
      errorType: 'server',
    };
  }
}

/**
 * Polls Kling AI task until terminal status ('succeed' or 'failed') or timeout.
 */
export async function pollKlingTaskUntilComplete(
  taskId: string,
  modelName?: string,
  onProgress?: (result: KlingTaskResult, elapsedSec: number) => void,
  pollIntervalMs = 3000,
  maxWaitMs = 180000 // 3 minutes timeout
): Promise<KlingTaskResult> {
  const startTime = Date.now();

  while (Date.now() - startTime < maxWaitMs) {
    const elapsedSec = Math.floor((Date.now() - startTime) / 1000);
    const result = await checkKlingTaskStatus(taskId, modelName);

    if (onProgress) {
      onProgress(result, elapsedSec);
    }

    if (!result.success) {
      return result;
    }

    if (result.status === 'succeed') {
      return result;
    }

    if (result.status === 'failed') {
      return {
        ...result,
        error: result.statusMsg || 'Kling AI video generation failed or was rejected by content risk control.',
      };
    }

    // Wait before next poll
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
  }

  return {
    success: false,
    taskId,
    status: 'failed',
    error: 'Generation timed out waiting for Kling AI rendering (exceeded 3 minutes). The task may still finish on Kling servers.',
    errorType: 'general',
  };
}

/**
 * Saves a generated video directly to Cloudflare R2 under the /promo-videos/ prefix
 * without altering or touching any product records in D1.
 */
export async function saveKlingVideoToR2(
  videoUrl: string,
  productTitle?: string
): Promise<KlingSaveR2Result> {
  try {
    const res = await fetch('/api/admin/kling-save-r2', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAdminHeaders(),
      },
      body: JSON.stringify({
        videoUrl,
        title: productTitle || 'kling-promo-short',
      }),
    });

    const data = (await res.json().catch(() => ({}))) as any;

    if (!res.ok || !data.success) {
      return {
        success: false,
        url: '',
        error: data.error || `Failed to save video to Cloudflare R2 (HTTP ${res.status}).`,
      };
    }

    return {
      success: true,
      url: data.url,
      key: data.key,
      fileName: data.fileName,
      sizeBytes: data.sizeBytes,
    };
  } catch (err: any) {
    return {
      success: false,
      url: '',
      error: err?.message || 'Network error saving video to Cloudflare R2.',
    };
  }
}

/**
 * Triggers a browser download of the video file.
 */
export async function downloadKlingVideo(videoUrl: string, filename = 'kling-promo-9x16.mp4') {
  try {
    const resp = await fetch(videoUrl);
    const blob = await resp.blob();
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
  } catch {
    // Direct window open fallback if CORS restricts blob download
    const link = document.createElement('a');
    link.href = videoUrl;
    link.target = '_blank';
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}

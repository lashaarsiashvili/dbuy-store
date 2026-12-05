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

export const KLING_NEGATIVE_PROMPT =
  'people, person, human model, hands, faces, 2D picture frame, flat photo card, collage, split-screen boxes, infographic text overlays, annotations, watermarks, blurry, distortion, low quality, glitch, deformed';

export const KLING_PROMPT_PRESETS: KlingPromptPreset[] = [
  {
    id: 'studio_360',
    name: '360° Isolated 3D Studio Orbit',
    nameKa: '360° 3D სტუდიური ორბიტა',
    description: 'Smooth 360-degree 3D rotation of the isolated product alone on a clean modern studio stage with cyan and warm amber rim lighting.',
    promptBuilder: (title) =>
      `Smooth 360-degree 3D studio camera orbit showcasing ONLY the isolated ${title} rotating gracefully in a clean modern 3D studio environment, dramatic cyan and warm amber rim lighting, subtle floating micro bokeh, photorealistic luxury advertisement, zero people, zero 2D frames, zero text overlays.`,
  },
  {
    id: 'slow_zoom_shimmer',
    name: 'Macro Texture, Hardware & Zipper Zoom',
    nameKa: 'მაკრო ტექსტურის და დეტალების ზუმი',
    description: 'Smooth cinematic macro zoom across leather/surface grain, gold/metal hardware, zippers, and fine craftsmanship.',
    promptBuilder: (title) =>
      `Smooth cinematic macro push-in glide across the isolated ${title} highlighting vegan leather texture, metallic hardware, zippers, stitching, and compartments with sweeping studio softbox reflections, ultra-sharp 4K 3D fidelity, zero people, zero 2D cards, zero text.`,
  },
  {
    id: 'floating_levitation',
    name: 'Weightless 3D Studio Levitation',
    nameKa: '3D სტუდიური ლევიტაცია',
    description: 'Product floats smoothly in clean 3D studio space, rotating slowly across multiple angles with volumetric light beams.',
    promptBuilder: (title) =>
      `Weightless 3D kinetic levitation as ONLY the isolated ${title} floats and rotates smoothly across angles in a sleek obsidian 3D studio stage, volumetric spotlight beams, soft floor contact shadow, zero human hands or models, zero 2D frames or collages.`,
  },
  {
    id: 'lifestyle_unveil',
    name: 'Sculpted Podium & Golden Rim Sweep',
    nameKa: 'ოქროსფერი სტუდიური პოდიუმი',
    description: 'Clean studio turntable showcase with warm directional sunlight sweep highlighting curves, straps, and finish.',
    promptBuilder: (title) =>
      `Cinematic 3D studio turntable revealing ONLY the isolated ${title} resting cleanly with soft volumetric directional light sweeping across its finish, curves, and hardware, refined architectural studio shadows, zero people, zero text overlays.`,
  },
  {
    id: 'cyber_dynamic',
    name: 'High-Energy 3D Orbit & Capacity Showcase',
    nameKa: 'დინამიური 3D ორბიტა & ტევადობა',
    description: 'Dynamic smooth orbital sweep showcasing structural capacity, silhouette depth, and flagship rim highlights.',
    promptBuilder: (title) =>
      `High-energy smooth 3D studio camera sweep around ONLY the isolated ${title} emphasizing dimensional depth, capacity, and surface sheen under crisp cyan and golden rim lights, sleek reflective dark studio floor, zero 2D picture frames, zero text.`,
  },
];

export function generateDefaultKlingPrompt(product?: Product | null): string {
  const title = (product?.title || 'the featured product').trim();
  const category = (product?.category || '').trim();
  const catDesc = category ? ` (${category})` : '';
  return `Smooth 360-degree 3D studio rotation showcasing ONLY the isolated ${title}${catDesc} floating over a clean modern 3D studio podium, smooth macro push-in highlighting texture, metallic hardware, zippers and structural details, dramatic cyan and warm amber rim lighting, photorealistic commercial film, zero people, zero 2D frames, zero text overlays.`;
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

async function blobToBase64String(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * Saves a generated video directly to Cloudflare R2 under the /promo-videos/ prefix
 * without altering or touching any product records in D1.
 */
export async function saveKlingVideoToR2(
  videoUrl: string,
  productTitle?: string,
  videoBlob?: Blob | null
): Promise<KlingSaveR2Result> {
  try {
    let payload: Record<string, any> = {
      title: productTitle || 'kling-promo-short',
    };

    if (videoBlob instanceof Blob) {
      payload.videoBase64 = await blobToBase64String(videoBlob);
      payload.mimeType = videoBlob.type || 'video/mp4';
    } else if (videoUrl.startsWith('blob:')) {
      const resp = await fetch(videoUrl);
      const fetchedBlob = await resp.blob();
      payload.videoBase64 = await blobToBase64String(fetchedBlob);
      payload.mimeType = fetchedBlob.type || 'video/mp4';
    } else {
      payload.videoUrl = videoUrl;
    }

    const res = await fetch('/api/admin/kling-save-r2', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAdminHeaders(),
      },
      body: JSON.stringify(payload),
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
    if (videoUrl.startsWith('blob:')) {
      const link = document.createElement('a');
      link.href = videoUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }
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

import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { Product } from '../types';
import {
  CommercialAspectRatio,
  CommercialMusicMood,
  CommercialScenePlan,
  DBUY_SHORTS_ENGINE_CONFIG,
  ENFORCED_NEGATIVE_PROMPT,
  sanitizeCommercialCopy,
} from './videoPromptOptimizer';
import {
  PromoVideoGenerationProgress,
  PromoVideoGenerationResult,
  renderCommercialAudioMix,
} from './tiktokVideoGenerator';
import {
  DBUY_INTRO_DURATION_SEC,
  DBUY_OUTRO_DURATION_SEC,
  drawCenteredSubscribeCtaButton,
  drawVectorSocialIcon,
  extractProductCutout,
  isPlaceholderOrInvalidImageUrl,
  renderWebsiteIntro,
  renderWebsiteOutro,
} from './product3dStageRenderer';

export { DBUY_OUTRO_DURATION_SEC };
const FPS = 30;
const SAMPLE_RATE = 44100;
const CHANNELS = 2;

export interface InlineAiImagePayload {
  base64: string;
  mimeType: string;
}

export interface VeoClipGenerationResult {
  blob: Blob;
  mimeType: string;
  modelUsed: string;
  operationName: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function easeOutCubic(x: number): number {
  const t = clamp(x, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(x: number): number {
  const t = clamp(x, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function resolveCanvasSafeUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:') || trimmed.startsWith('/')) {
    return trimmed;
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const u = new URL(trimmed);
      if (typeof window !== 'undefined' && u.origin === window.location.origin) {
        return trimmed;
      }
    } catch {
      // Fall through to proxy
    }
    return `/api/image-proxy?url=${encodeURIComponent(trimmed)}`;
  }
  return trimmed;
}

async function loadImageElement(url: string): Promise<HTMLImageElement | null> {
  const safeUrl = resolveCanvasSafeUrl(url);
  if (!safeUrl) return null;

  const tryLoad = (src: string, withCrossOrigin = true): Promise<HTMLImageElement | null> =>
    new Promise((resolve) => {
      const img = new Image();
      if (withCrossOrigin) {
        img.crossOrigin = 'anonymous';
      }
      const timer = window.setTimeout(() => resolve(null), 10000);
      img.onload = () => {
        window.clearTimeout(timer);
        resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        resolve(null);
      };
      img.src = src;
    });

  // Fetch -> Blob -> DataURL ensures zero CORS errors when compositing R2 images
  if (!safeUrl.startsWith('data:') && !safeUrl.startsWith('blob:')) {
    try {
      const res = await fetch(safeUrl, { mode: 'cors' });
      if (res.ok) {
        const blob = await res.blob();
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('FileReader error'));
          reader.readAsDataURL(blob);
        });
        if (dataUrl) {
          const fromBlob = await tryLoad(dataUrl, false);
          if (fromBlob) return fromBlob;
        }
      }
    } catch {
      // Fallback to direct Image
    }
  }

  const primary = await tryLoad(safeUrl, true);
  if (primary) return primary;
  if (safeUrl.startsWith('/')) {
    const localFallback = await tryLoad(safeUrl, false);
    if (localFallback) return localFallback;
  }
  if (safeUrl !== url && /^https?:\/\//i.test(url)) {
    return tryLoad(url, true);
  }
  return null;
}

/**
 * Verifies a video Blob decodes real non-zero video frames (videoWidth > 0 && videoHeight > 0)
 * so a black screen is never rendered in <video>.
 */
export async function verifyPlayableVideoBlob(
  blob: Blob,
  label = 'Video'
): Promise<{ width: number; height: number; durationSec: number }> {
  if (!blob || blob.size < 1024) {
    throw new Error(`${label} file is empty or corrupted.`);
  }
  const objectUrl = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(
        () => reject(new Error(`${label} timed out while verifying video frames.`)),
        15000
      );
      const done = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onloadeddata = done;
      video.oncanplay = done;
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error(`${label} stream could not be decoded by the browser.`));
      };
      video.load();
    });

    if (video.videoWidth === 0 || video.videoHeight === 0) {
      await seekVideoToTime(video, 0.08);
    }

    if (video.videoWidth <= 0 || video.videoHeight <= 0) {
      throw new Error(`${label} decoded with 0×0 video frames (black screen prevented).`);
    }

    const durationSec =
      Number.isFinite(video.duration) && video.duration > 0.2 ? video.duration : 0;
    return { width: video.videoWidth, height: video.videoHeight, durationSec };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Converts selected product photo URLs into clean, compact base64 JPEG payloads
 * for multimodal Gemini Director planning and Google Veo Image-to-Video input.
 */
export async function prepareProductImagesForAi(
  urls: string[],
  options?: {
    maxDim?: number;
    maxWidth?: number;
    maxCount?: number;
    quality?: number;
    targetAspectRatio?: CommercialAspectRatio;
  }
): Promise<InlineAiImagePayload[]> {
  const maxDim = options?.maxDim ?? 720;
  const maxWidth = options?.maxWidth ?? 720;
  const maxCount = options?.maxCount ?? 4;
  const quality = options?.quality ?? 0.85;
  const uniqueUrls = Array.from(
    new Set(urls.filter((u) => !isPlaceholderOrInvalidImageUrl(u)))
  ).slice(0, maxCount);

  if (uniqueUrls.length === 0) return [];

  const loaded = await Promise.all(uniqueUrls.map((u) => loadImageElement(u)));
  const payloads: InlineAiImagePayload[] = [];

  for (const img of loaded) {
    if (!img) continue;
    try {
      const canvas = document.createElement('canvas');
      let targetW = img.naturalWidth;
      let targetH = img.naturalHeight;

      if (options?.targetAspectRatio) {
        // Isolate product subject cleanly onto a seamless 3D studio stage (zero blurred 2D picture frames!)
        const isolatedCutout = await extractProductCutout(img).catch(() => null);
        const drawSrc: HTMLCanvasElement | HTMLImageElement = isolatedCutout || img;
        const srcW = isolatedCutout ? isolatedCutout.width : img.naturalWidth;
        const srcH = isolatedCutout ? isolatedCutout.height : img.naturalHeight;

        if (options.targetAspectRatio === '9:16') {
          targetW = Math.min(maxWidth, 540);
          targetH = Math.round((targetW * 16) / 9);
        } else {
          targetW = Math.min(maxWidth, 720);
          targetH = Math.round((targetW * 9) / 16);
        }
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;

        // Vibrant Purple & Violet 3D Studio Cyclorama + Circular Pedestal Stage (match Mode 1 aesthetic)
        const pal = DBUY_SHORTS_ENGINE_CONFIG.purpleStudioPalette;
        const bgGrad = ctx.createLinearGradient(0, 0, 0, targetH);
        bgGrad.addColorStop(0, pal.bgTop);
        bgGrad.addColorStop(0.45, '#5B21B6');
        bgGrad.addColorStop(0.78, '#2E1065');
        bgGrad.addColorStop(1, pal.bgFloor);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, targetW, targetH);

        // Twin overhead volumetric spotlight cones
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const beamGrad = ctx.createLinearGradient(targetW * 0.25, 0, targetW * 0.5, targetH * 0.78);
        beamGrad.addColorStop(0, 'rgba(243, 232, 255, 0.26)');
        beamGrad.addColorStop(1, 'rgba(139, 92, 246, 0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(targetW * 0.14, 0);
        ctx.lineTo(targetW * 0.86, 0);
        ctx.lineTo(targetW * 0.96, targetH * 0.78);
        ctx.lineTo(targetW * 0.04, targetH * 0.78);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Radial lilac studio key light
        const keyGlow = ctx.createRadialGradient(
          targetW / 2,
          targetH * 0.42,
          12,
          targetW / 2,
          targetH * 0.42,
          Math.max(targetW, targetH) * 0.52
        );
        keyGlow.addColorStop(0, 'rgba(216, 180, 254, 0.36)');
        keyGlow.addColorStop(0.6, 'rgba(124, 58, 237, 0.14)');
        keyGlow.addColorStop(1, 'rgba(15, 5, 36, 0)');
        ctx.fillStyle = keyGlow;
        ctx.fillRect(0, 0, targetW, targetH);

        // Luminous 3D circular pedestal + neon floor rings underneath isolated product
        const podiumY = Math.round(targetH * 0.75);
        const podRx = Math.round(targetW * 0.34);
        const podRy = Math.round(targetW * 0.075);

        ctx.strokeStyle = 'rgba(216, 180, 254, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(targetW / 2, podiumY + 12, podRx * 1.24, podRy * 1.32, 0, 0, Math.PI * 2);
        ctx.stroke();

        const podTopGrad = ctx.createRadialGradient(
          targetW / 2,
          podiumY,
          8,
          targetW / 2,
          podiumY,
          podRx
        );
        podTopGrad.addColorStop(0, '#FFFFFF');
        podTopGrad.addColorStop(0.7, '#EDE9FE');
        podTopGrad.addColorStop(1, '#A78BFA');
        ctx.fillStyle = podTopGrad;
        ctx.beginPath();
        ctx.ellipse(targetW / 2, podiumY, podRx, podRy, 0, 0, Math.PI * 2);
        ctx.fill();

        // Grounding elliptical contact shadow under floating object
        const shadowGrad = ctx.createRadialGradient(
          targetW / 2,
          podiumY - 2,
          6,
          targetW / 2,
          podiumY - 2,
          podRx * 0.68
        );
        shadowGrad.addColorStop(0, 'rgba(15, 5, 36, 0.52)');
        shadowGrad.addColorStop(1, 'rgba(15, 5, 36, 0)');
        ctx.fillStyle = shadowGrad;
        ctx.beginPath();
        ctx.ellipse(targetW / 2, podiumY - 2, podRx * 0.68, Math.round(podRy * 0.55), 0, 0, Math.PI * 2);
        ctx.fill();

        const padX = Math.round(targetW * 0.14);
        const availW = targetW - padX * 2;
        const availH = Math.round(targetH * 0.54);
        const containScale = Math.min(availW / Math.max(1, srcW), availH / Math.max(1, srcH));
        const dw = srcW * containScale;
        const dh = srcH * containScale;
        const prodY = Math.round(podiumY - dh * 0.92);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.save();
        ctx.shadowColor = 'rgba(233, 213, 255, 0.65)';
        ctx.shadowBlur = 24;
        ctx.drawImage(drawSrc, (targetW - dw) / 2, prodY, dw, dh);
        ctx.restore();
      } else {
        const widthCapScale = targetW > maxWidth ? maxWidth / targetW : 1;
        const dimCapScale = Math.min(1, maxDim / Math.max(targetW, targetH));
        const scale = Math.min(1, widthCapScale, dimCapScale);
        targetW = Math.max(64, Math.round(targetW * scale));
        targetH = Math.max(64, Math.round(targetH * scale));
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, targetW, targetH);
      }

      let activeQuality = quality;
      let dataUrl = canvas.toDataURL('image/jpeg', activeQuality);
      let base64 = dataUrl.split(',')[1] || '';
      // Ensure base64 stays safely under proxy/Worker payload limits
      while (base64.length > 650_000 && activeQuality > 0.6) {
        activeQuality = Math.max(0.6, activeQuality - 0.1);
        dataUrl = canvas.toDataURL('image/jpeg', activeQuality);
        base64 = dataUrl.split(',')[1] || '';
      }
      if (base64.length > 100) {
        payloads.push({ base64, mimeType: 'image/jpeg' });
      }
    } catch {
      // Skip tainted/unreadable images gracefully
    }
  }

  return payloads;
}

/**
 * Step B Client — Launches Google Veo Image-to-Video via /api/video-ad/generate-video,
 * polls the long-running operation until complete, and downloads the MP4 Blob.
 */
export async function generateVeoVideoClip(
  params: {
    heroImageUrl: string;
    prompt: string;
    negativePrompt?: string;
    aspectRatio: CommercialAspectRatio;
    durationSeconds?: number;
  },
  onProgress?: (progress: PromoVideoGenerationProgress) => void
): Promise<VeoClipGenerationResult> {
  onProgress?.({
    stage: 'veo',
    progressPct: 16,
    message: 'Preparing Hero Product Frame for Google Veo...',
    detail: `Formatting ${params.aspectRatio} Hero visual input for Image-to-Video`,
  });

  const preparedHero = await prepareProductImagesForAi([params.heroImageUrl], {
    maxCount: 1,
    maxWidth: 720,
    quality: 0.85,
    targetAspectRatio: params.aspectRatio,
  });

  if (preparedHero.length === 0) {
    throw new Error('Could not load the selected Hero product photo for Google Veo.');
  }

  // Strictly enforce 6-8s per Veo clip (never send 15s directly to Veo API)
  const safeDurationSeconds = Math.max(
    6,
    Math.min(8, Math.round(Number(params.durationSeconds) || 8))
  );

  onProgress?.({
    stage: 'veo',
    progressPct: 22,
    message: 'Submitting Image-to-Video Job to Google Veo...',
    detail: 'Sending compressed Hero frame + Gemini Director cinematic motion prompt',
  });

  const requestBody = JSON.stringify({
    prompt: params.prompt,
    negativePrompt: params.negativePrompt || ENFORCED_NEGATIVE_PROMPT,
    aspectRatio: params.aspectRatio,
    durationSeconds: safeDurationSeconds,
    imageBase64: preparedHero[0].base64,
    imageMimeType: preparedHero[0].mimeType,
  });

  let startRes = await fetch('/api/video-ad/generate-video', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: requestBody,
  });

  // Retry once after 2 seconds on transient 502/503 proxy/gateway errors
  if (startRes.status === 502 || startRes.status === 503) {
    onProgress?.({
      stage: 'veo',
      progressPct: 23,
      message: 'Retrying Google Veo connection after transient gateway error...',
      detail: `Received HTTP ${startRes.status} — retrying automatically in 2s`,
    });
    await new Promise((r) => setTimeout(r, 2000));
    startRes = await fetch('/api/video-ad/generate-video', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: requestBody,
    });
  }

  const rawStartText = await startRes.text().catch(() => '');
  let startData: any = {};
  try {
    startData = rawStartText ? JSON.parse(rawStartText) : {};
  } catch {
    startData = {};
  }

  if (!startRes.ok || !startData?.success || !startData?.operationName) {
    const cleanFallback = rawStartText
      ? rawStartText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 280)
      : '';
    const err: any = new Error(
      startData?.error ||
        (cleanFallback
          ? `Google Veo failed (HTTP ${startRes.status}): ${cleanFallback}`
          : `Google Veo failed to start generation (HTTP ${startRes.status}).`)
    );
    err.errorCode = startData?.errorCode;
    err.requiresBilling = Boolean(startData?.requiresBilling);
    throw err;
  }

  const operationName: string = startData.operationName;
  const modelUsed: string = startData.modelUsed || 'veo-2.0-generate-001';
  let status: string = startData.status || 'processing';
  let downloadUrl: string =
    startData.downloadUrl ||
    `/api/video-ad/generate-video?operationName=${encodeURIComponent(operationName)}&download=1`;
  let mimeType: string = startData.mimeType || 'video/mp4';

  const startTimeMs = Date.now();
  const maxWaitMs = 360_000; // 6 minutes max
  let pollAttempt = 0;

  while (status !== 'completed') {
    const elapsedSec = Math.round((Date.now() - startTimeMs) / 1000);
    if (Date.now() - startTimeMs > maxWaitMs) {
      throw new Error('Google Veo generation timed out after 6 minutes. Please try again.');
    }

    const simulatedPct = Math.min(62, Math.round(25 + (1 - Math.exp(-elapsedSec / 45)) * 38));
    onProgress?.({
      stage: 'veo',
      progressPct: simulatedPct,
      message: `Google Veo Generating Live AI Video (${elapsedSec}s)...`,
      detail: `Model: ${modelUsed} · Synthesizing realistic motion, lighting & cinematography`,
    });

    await new Promise((resolve) => setTimeout(resolve, pollAttempt < 2 ? 4000 : 5500));
    pollAttempt++;

    let pollRes = await fetch(
      `/api/video-ad/generate-video?operationName=${encodeURIComponent(operationName)}`
    );
    if (pollRes.status === 502 || pollRes.status === 503) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      pollRes = await fetch(
        `/api/video-ad/generate-video?operationName=${encodeURIComponent(operationName)}`
      );
    }

    const rawPollText = await pollRes.text().catch(() => '');
    let pollData: any = {};
    try {
      pollData = rawPollText ? JSON.parse(rawPollText) : {};
    } catch {
      pollData = {};
    }

    if (!pollRes.ok || pollData?.success === false || pollData?.status === 'failed') {
      const cleanPollFallback = rawPollText
        ? rawPollText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 280)
        : '';
      throw new Error(
        pollData?.error ||
          (cleanPollFallback
            ? `Google Veo poll failed (HTTP ${pollRes.status}): ${cleanPollFallback}`
            : `Google Veo generation failed during polling (HTTP ${pollRes.status}).`)
      );
    }

    status = pollData.status || 'processing';
    if (pollData.downloadUrl) downloadUrl = pollData.downloadUrl;
    if (pollData.mimeType) mimeType = pollData.mimeType;
  }

  onProgress?.({
    stage: 'veo',
    progressPct: 66,
    message: 'Downloading Generated Google Veo Video Clip...',
    detail: `${modelUsed} clip completed — preparing studio audio & DBuy outro`,
  });

  const downloadRes = await fetch(downloadUrl);
  if (!downloadRes.ok) {
    const maybeErr = await downloadRes.json().catch(() => null);
    throw new Error(
      maybeErr?.error || `Failed to download Veo video clip (HTTP ${downloadRes.status}).`
    );
  }

  const contentType = (downloadRes.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('application/json') || contentType.startsWith('text/')) {
    const errText = await downloadRes.text().catch(() => '');
    throw new Error(errText || 'Veo download endpoint returned an unexpected error payload.');
  }

  const blob = await downloadRes.blob();
  if (!blob || blob.size < 1024) {
    throw new Error('Downloaded Google Veo video file was empty.');
  }

  // Decode & verify real frames before proceeding so black screens never happen
  await verifyPlayableVideoBlob(blob, 'Google Veo AI clip');

  return {
    blob,
    mimeType: blob.type || mimeType || 'video/mp4',
    modelUsed,
    operationName,
  };
}

// ============================================================================
// Canvas Drawing Helpers — Synced Subtitles & Official 2.5s DBuy Branded Outro
// ============================================================================
function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines) {
    let last = lines[maxLines - 1];
    while (ctx.measureText(last).width > maxWidth && last.length > 4) {
      last = last.slice(0, -2) + '…';
    }
    lines[maxLines - 1] = last;
  }
  return lines;
}

function drawCoverVideoFrame(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  width: number,
  height: number,
  zoom = 1,
  panOffsetX = 0
) {
  const vw = Math.max(1, video.videoWidth || width);
  const vh = Math.max(1, video.videoHeight || height);
  const videoRatio = vw / vh;
  const boxRatio = width / height;

  let drawW: number;
  let drawH: number;
  if (videoRatio > boxRatio) {
    drawH = height;
    drawW = drawH * videoRatio;
  } else {
    drawW = width;
    drawH = drawW / videoRatio;
  }

  drawW *= zoom;
  drawH *= zoom;
  const drawX = (width - drawW) / 2 + panOffsetX;
  const drawY = (height - drawH) / 2;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(video, drawX, drawY, drawW, drawH);
}

/**
 * Draws the official DBuy 3D Blue Shopping Bag Logo with White Checkmark
 * matching src/components/BrandLogo.tsx (bag-cart) vector geometry.
 */
function drawOfficialDBuyBagLogo(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  sizePx: number
) {
  const scale = sizePx / 48;
  ctx.save();
  ctx.translate(centerX - sizePx / 2, centerY - sizePx / 2);
  ctx.scale(scale, scale);

  // Back handle
  const backHandle = new Path2D(
    'M19.5 14.5V10.5C19.5 6.8 22.4 4.2 26 4.2C29.6 4.2 32.5 6.8 32.5 10.5V14.5'
  );
  ctx.strokeStyle = '#0037B3';
  ctx.lineWidth = 3.1;
  ctx.lineCap = 'round';
  ctx.stroke(backHandle);

  // Inner top rim
  const innerRim = new Path2D('M10 13.5L31 12.2L39.5 14.8L29.5 16Z');
  ctx.fillStyle = '#002B94';
  ctx.fill(innerRim);

  // 3D Right side gusset
  const sideGrad = ctx.createLinearGradient(29, 13, 41, 41);
  sideGrad.addColorStop(0, '#0052E8');
  sideGrad.addColorStop(1, '#0035B5');
  const sidePath = new Path2D(
    'M29.5 13.2L39.5 14.8L41.5 36.5C41.7 38.7 40.2 40.6 38 41L29.5 42.5V13.2Z'
  );
  ctx.fillStyle = sideGrad;
  ctx.fill(sidePath);

  // Front bag body
  const frontGrad = ctx.createLinearGradient(6, 42, 30, 12);
  frontGrad.addColorStop(0, '#19B5FE');
  frontGrad.addColorStop(0.55, '#0D92FF');
  frontGrad.addColorStop(1, '#0066FF');
  const frontPath = new Path2D(
    'M8.5 16.5C8.7 14.5 10.3 13 12.3 13H28.5C30.5 13 32.1 14.5 32.3 16.5L34 38.2C34.2 40.7 32.2 42.8 29.7 42.8H10.5C8 42.8 6 40.7 6.2 38.2L8.5 16.5Z'
  );
  ctx.fillStyle = frontGrad;
  ctx.fill(frontPath);

  // Front handle
  const handleGrad = ctx.createLinearGradient(12, 4, 26, 16);
  handleGrad.addColorStop(0, '#1D63F0');
  handleGrad.addColorStop(1, '#003EC2');
  const frontHandle = new Path2D(
    'M13 16V11.2C13 7.2 15.9 4.5 19.6 4.5C23.3 4.5 26.2 7.2 26.2 11.2V16'
  );
  ctx.strokeStyle = handleGrad;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.stroke(frontHandle);

  // Crisp White Checkmark
  const checkPath = new Path2D('M15.2 27.5L19.2 31.8L25.8 23.8');
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3.3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(checkPath);

  ctx.restore();
}

/**
 * Renders the crisp 2.5-second Branded DBuy Outro Card featuring:
 * - Official DBuy Blue Shopping Bag with White Checkmark
 * - "DBuy" wordmark + "Tech for a Better You" slogan
 * - Optional Price Offer pill
 * - Clear Call-To-Action URL: www.dbuystore.com
 */
function renderDBuyBrandedOutroCard(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  outroTimeSec: number,
  outroDurationSec: number,
  priceBannerText: string,
  alpha: number
) {
  const isLandscape = width > height;
  if (!isLandscape) {
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    renderWebsiteOutro(ctx, clamp(outroTimeSec / Math.max(0.1, outroDurationSec), 0, 1), width, height);
    ctx.restore();
    return;
  }

  const enter = easeOutCubic(clamp(outroTimeSec / 0.55, 0, 1));
  const subEnter = easeOutCubic(clamp((outroTimeSec - 0.18) / 0.5, 0, 1));
  const ctaEnter = easeOutCubic(clamp((outroTimeSec - 0.35) / 0.5, 0, 1));
  const pulse = 0.5 + 0.5 * Math.sin(outroTimeSec * 4.2);

  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);

  const pal = DBUY_SHORTS_ENGINE_CONFIG.purpleStudioPalette;
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, pal.bgTop);
  bgGrad.addColorStop(0.55, pal.bgMid);
  bgGrad.addColorStop(1, pal.bgFloor);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  const auraRadius = Math.max(width, height) * 0.56;
  const auraGrad = ctx.createRadialGradient(
    width / 2,
    height * 0.34,
    24,
    width / 2,
    height * 0.34,
    auraRadius
  );
  auraGrad.addColorStop(0, 'rgba(167, 139, 250, 0.28)');
  auraGrad.addColorStop(0.5, 'rgba(109, 40, 217, 0.14)');
  auraGrad.addColorStop(1, 'rgba(15, 5, 36, 0)');
  ctx.fillStyle = auraGrad;
  ctx.fillRect(0, 0, width, height);

  const cx = width / 2;
  const cy = height * 0.285;
  const bagSize = 90;
  const logoSlideY = (1 - enter) * 20;
  const logoScale = 0.88 + enter * 0.12;

  ctx.save();
  ctx.translate(cx, cy - 80 + logoSlideY);
  ctx.scale(logoScale, logoScale);
  drawOfficialDBuyBagLogo(ctx, 0, 0, bagSize);
  ctx.restore();

  ctx.save();
  ctx.globalAlpha = clamp(alpha * enter, 0, 1);
  const titleY = cy - 8 + (1 - enter) * 16;
  ctx.font = '900 50px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DBUY Store', cx, titleY);

  ctx.globalAlpha = clamp(alpha * subEnter, 0, 1);
  const promptY = titleY + 42 + (1 - subEnter) * 10;
  ctx.font = '600 21px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillStyle = '#CBD5E1';
  ctx.fillText('Shop Worldwide · Official Store Collection', cx, promptY);
  ctx.restore();

  const cleanPrice = sanitizeCommercialCopy(priceBannerText);
  const urlText = 'www.dbuystore.com';
  ctx.save();
  ctx.globalAlpha = clamp(alpha * ctaEnter, 0, 1);
  ctx.font = '800 26px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const urlW = ctx.measureText(urlText).width + 72;
  const urlH = 54;
  const urlY = cy + 56 + (1 - ctaEnter) * 14;

  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 22;
  ctx.fillStyle = 'rgba(17, 24, 39, 0.92)';
  drawRoundedRect(ctx, cx - urlW / 2, urlY, urlW, urlH, urlH / 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(urlText, cx, urlY + urlH / 2 + 1);

  const ctaBtnY = urlY + urlH + 40;
  const ctaBtnH = 48;
  drawCenteredSubscribeCtaButton(
    ctx,
    cx,
    ctaBtnY,
    'SUBSCRIBE FOR MORE DEALS',
    18,
    Math.min(width * 0.72, 540),
    ctaBtnH,
    1 + pulse * 0.025,
    true
  );

  if (cleanPrice) {
    ctx.font = '700 16px Inter, sans-serif';
    ctx.fillStyle = '#FDE047';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cleanPrice, cx, ctaBtnY + ctaBtnH / 2 + 20);
  }
  ctx.restore();

  const platforms: Array<{
    platform: 'youtube' | 'tiktok' | 'instagram' | 'facebook';
    label: string;
    handle: string;
    border: string;
  }> = [
    { platform: 'youtube', label: 'YouTube', handle: '@DbuyStore', border: 'rgba(239, 68, 68, 0.5)' },
    { platform: 'tiktok', label: 'TikTok', handle: '@dbuy.store', border: 'rgba(255, 255, 255, 0.22)' },
    { platform: 'instagram', label: 'Instagram', handle: '@dbuy.store', border: 'rgba(255, 255, 255, 0.22)' },
    { platform: 'facebook', label: 'Facebook', handle: 'DbuyStore', border: 'rgba(255, 255, 255, 0.22)' },
  ];
  const cardW = 224;
  const cardH = 70;
  const gap = 16;
  const startX = cx - (platforms.length * cardW + (platforms.length - 1) * gap) / 2;
  const rowY = ctaBtnY + (cleanPrice ? 58 : 42);

  platforms.forEach((item, idx) => {
    const itemAlpha = clamp(alpha * easeOutCubic(clamp((outroTimeSec - 0.32 - idx * 0.08) / 0.35, 0, 1)), 0, 1);
    const x = startX + idx * (cardW + gap);
    ctx.save();
    ctx.globalAlpha = itemAlpha;
    ctx.fillStyle = 'rgba(17, 24, 39, 0.88)';
    drawRoundedRect(ctx, x, rowY, cardW, cardH, 16);
    ctx.fill();
    ctx.strokeStyle = item.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    drawVectorSocialIcon(ctx, item.platform, x + 32, rowY + cardH / 2, 32);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '700 12px Inter, sans-serif';
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(item.label.toUpperCase(), x + 56, rowY + cardH * 0.34);
    ctx.font = '800 17px Inter, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(item.handle, x + 56, rowY + cardH * 0.67);
    ctx.restore();
  });

  const fadeOut = clamp((outroDurationSec - outroTimeSec) / 0.22, 0, 1);
  if (fadeOut < 1) {
    ctx.fillStyle = `rgba(15, 5, 36, ${(1 - fadeOut) * 0.45})`;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.restore();
}

interface CaptionBeat {
  startSec: number;
  endSec: number;
  text: string;
  headline?: string;
}

function buildSyncedCaptionTimeline(
  voiceoverScript: string,
  scenes: CommercialScenePlan[],
  mainDurationSec: number
): CaptionBeat[] {
  const sceneLines = scenes
    .map((s) => ({
      text: sanitizeCommercialCopy(s.voiceoverLine || ''),
      headline: sanitizeCommercialCopy(s.headline || ''),
    }))
    .filter((item) => Boolean(item.text));

  let rawBeats: Array<{ text: string; headline?: string }> = sceneLines;

  if (rawBeats.length === 0) {
    const cleanScript = sanitizeCommercialCopy(voiceoverScript || '');
    const sentences = cleanScript
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    rawBeats = sentences.map((text) => ({ text }));
  }

  if (rawBeats.length === 0) return [];

  const startOffset = 0.35;
  const usableWindow = Math.max(2, mainDurationSec - startOffset - 0.35);
  const wordWeights = rawBeats.map((b) => Math.max(3, b.text.split(/\s+/).length));
  const totalWeight = wordWeights.reduce((a, b) => a + b, 0);

  const beats: CaptionBeat[] = [];
  let cursor = startOffset;
  for (let i = 0; i < rawBeats.length; i++) {
    const dur = (wordWeights[i] / totalWeight) * usableWindow;
    const end = i === rawBeats.length - 1 ? startOffset + usableWindow : cursor + dur;
    beats.push({
      startSec: cursor,
      endSec: end,
      text: rawBeats[i].text,
      headline: rawBeats[i].headline,
    });
    cursor = end;
  }

  return beats;
}

function renderVeoFrameOverlays(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  t: number,
  mainDurationSec: number,
  captions: CaptionBeat[],
  includeWebLinkOverlay: boolean
) {
  const isLandscape = width > height;
  const padX = isLandscape ? 48 : 32;
  // Strictly respect 9:16 Shorts Safe Zones: keep bottom 25% (y >= 0.75*h) & right 18% (x >= 0.82*w) free of HUD
  const safeRightX = isLandscape ? width - padX : width * 0.80;
  const safeCenterX = isLandscape ? width / 2 : (padX + safeRightX) / 2;
  const safeMaxW = safeRightX - padX;

  // Subtle top & bottom readability scrims (never obscuring center product!)
  const topScrimH = isLandscape ? 92 : Math.round(height * 0.22);
  const topScrim = ctx.createLinearGradient(0, 0, 0, topScrimH);
  topScrim.addColorStop(0, 'rgba(6, 9, 17, 0.62)');
  topScrim.addColorStop(1, 'rgba(6, 9, 17, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, width, topScrimH);

  const bottomScrimH = isLandscape ? 200 : Math.round(height * 0.36);
  const bottomScrim = ctx.createLinearGradient(0, height - bottomScrimH, 0, height);
  bottomScrim.addColorStop(0, 'rgba(6, 9, 17, 0)');
  bottomScrim.addColorStop(0.45, 'rgba(6, 9, 17, 0.5)');
  bottomScrim.addColorStop(1, 'rgba(6, 9, 17, 0.82)');
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, height - bottomScrimH, width, bottomScrimH);

  // Subtle Top-Left Official DBuy Mini Brand Mark (>= 12% top safe zone on 9:16)
  const topY = isLandscape ? 38 : Math.round(height * 0.135);
  ctx.save();
  drawOfficialDBuyBagLogo(ctx, padX + 16, topY, 32);
  ctx.font = `800 ${isLandscape ? 18 : 20}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('DBuy', padX + 38, topY + 1);
  ctx.restore();

  // Active Synced English Subtitle Caption Pill (strictly above bottom 25% & left of right 18% in 9:16)
  const activeCaption = captions.find((c) => t >= c.startSec && t < c.endSec);
  if (activeCaption) {
    const enter = easeOutCubic(clamp((t - activeCaption.startSec) / 0.24, 0, 1));
    const exit = easeOutCubic(clamp((activeCaption.endSec - t) / 0.2, 0, 1));
    const alpha = Math.min(enter, exit);
    const slideY = (1 - enter) * 10;

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);

    const fontSize = isLandscape ? 24 : 24;
    ctx.font = `800 ${fontSize}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    const maxW = safeMaxW - 36;
    const lines = wrapTextLines(ctx, activeCaption.text, maxW, 3);
    if (lines.length > 0) {
      const lineH = fontSize * 1.32;
      const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const boxW = Math.min(safeMaxW, maxLineW + 38);
      const boxH = lines.length * lineH + 22;
      const boxX = Math.max(padX, safeCenterX - boxW / 2);
      const maxSafeBottomY = isLandscape ? height - 88 : height * 0.70;
      const boxY = maxSafeBottomY - boxH + slideY;

      ctx.fillStyle = 'rgba(22, 10, 48, 0.84)';
      drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 16);
      ctx.fill();
      ctx.strokeStyle = 'rgba(216, 180, 254, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      let ly = boxY + 11;
      for (const line of lines) {
        ctx.fillText(line, boxX + boxW / 2, ly);
        ly += lineH;
      }
    }
    ctx.restore();
  }

  // Subtle URL watermark & progress bar strictly above bottom 25% & left of right 18% in 9:16
  if (includeWebLinkOverlay) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${isLandscape ? 14 : 15}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillStyle = 'rgba(243, 232, 255, 0.94)';
    const urlY = isLandscape ? height - 36 : height * 0.722;
    ctx.fillText('www.dbuystore.com', safeCenterX, urlY);
    ctx.restore();
  }

  // Thin purple-gold playback progress bar
  const barY = isLandscape ? height - 14 : height * 0.738;
  const barW = safeMaxW;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  drawRoundedRect(ctx, padX, barY, barW, 4, 2);
  ctx.fill();
  const fillW = Math.max(4, barW * clamp(t / Math.max(0.1, mainDurationSec), 0, 1));
  ctx.fillStyle = '#A78BFA';
  drawRoundedRect(ctx, padX, barY, fillW, 4, 2);
  ctx.fill();
}

async function loadVideoElementFromBlob(blob: Blob): Promise<{
  video: HTMLVideoElement;
  objectUrl: string;
  durationSec: number;
}> {
  const objectUrl = URL.createObjectURL(blob);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;

  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('Timed out decoding Google Veo clip.')), 20000);
    const done = () => {
      window.clearTimeout(timer);
      resolve();
    };
    video.onloadeddata = done;
    video.oncanplay = done;
    video.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error('Browser could not decode the generated Google Veo MP4 stream.'));
    };
    video.load();
  });

  if (video.videoWidth === 0 || video.videoHeight === 0) {
    await seekVideoToTime(video, 0.08);
  }
  if (video.videoWidth <= 0 || video.videoHeight <= 0) {
    URL.revokeObjectURL(objectUrl);
    throw new Error('Google Veo clip decoded with 0×0 dimensions (black screen prevented).');
  }

  const durationSec =
    Number.isFinite(video.duration) && video.duration > 0.5 ? video.duration : 8.0;
  return { video, objectUrl, durationSec };
}

async function seekVideoToTime(video: HTMLVideoElement, targetTimeSec: number): Promise<void> {
  const safeTarget = clamp(targetTimeSec, 0, Math.max(0.05, (video.duration || 8) - 0.03));
  if (Math.abs(video.currentTime - safeTarget) < 0.002 && video.readyState >= 2) {
    return;
  }
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener('seeked', finish);
      resolve();
    };
    video.addEventListener('seeked', finish, { once: true });
    window.setTimeout(finish, 350);
    try {
      video.currentTime = safeTarget;
    } catch {
      finish();
    }
  });
}

async function encodeCompositedWithWebCodecs(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  totalDurationSec: number,
  audioBuffer: AudioBuffer,
  drawFrameAt: (timeSec: number) => Promise<void>,
  onProgress?: (pct: number, detail: string) => void
): Promise<Blob> {
  const VideoEncoderCtor = (window as any).VideoEncoder;
  const VideoFrameCtor = (window as any).VideoFrame;
  const AudioEncoderCtor = (window as any).AudioEncoder;
  const AudioDataCtor = (window as any).AudioData;

  if (!VideoEncoderCtor || !VideoFrameCtor) {
    throw new Error('WebCodecs VideoEncoder is not available.');
  }

  const videoCodecs = [
    'avc1.64002a',
    'avc1.640032',
    'avc1.4d002a',
    'avc1.640028',
    'avc1.4d0028',
    'avc1.420028',
    'avc1.42001f',
  ];
  let chosenVideoCodec: string | null = null;
  for (const codec of videoCodecs) {
    try {
      const support = await VideoEncoderCtor.isConfigSupported({
        codec,
        width,
        height,
        bitrate: width >= 1080 || height >= 1920 ? 6_500_000 : 4_800_000,
        framerate: FPS,
      });
      if (support?.supported) {
        chosenVideoCodec = codec;
        break;
      }
    } catch {
      // Try next codec
    }
  }
  if (!chosenVideoCodec) {
    throw new Error('No supported H.264 codec found for WebCodecs.');
  }

  let canEncodeAac = false;
  if (AudioEncoderCtor && AudioDataCtor) {
    try {
      const aacSupport = await AudioEncoderCtor.isConfigSupported({
        codec: 'mp4a.40.2',
        sampleRate: SAMPLE_RATE,
        numberOfChannels: CHANNELS,
        bitrate: 128_000,
      });
      canEncodeAac = Boolean(aacSupport?.supported);
    } catch {
      canEncodeAac = false;
    }
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width, height },
    ...(canEncodeAac
      ? { audio: { codec: 'aac', sampleRate: SAMPLE_RATE, numberOfChannels: CHANNELS } }
      : {}),
    fastStart: 'in-memory',
  });

  let videoError: Error | null = null;
  const videoEncoder = new VideoEncoderCtor({
    output: (chunk: any, meta: any) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: (err: any) => {
      videoError = err instanceof Error ? err : new Error(String(err));
    },
  });

  videoEncoder.configure({
    codec: chosenVideoCodec,
    width,
    height,
    bitrate: width > 1000 ? 5_800_000 : 4_800_000,
    framerate: FPS,
    avc: { format: 'avc' },
  });

  const totalFrames = Math.ceil(totalDurationSec * FPS);
  const frameDurationUs = Math.round(1_000_000 / FPS);

  for (let i = 0; i < totalFrames; i++) {
    if (videoError) throw videoError;
    const t = i / FPS;
    await drawFrameAt(t);

    const frame = new VideoFrameCtor(canvas, {
      timestamp: i * frameDurationUs,
      duration: frameDurationUs,
    });
    videoEncoder.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
    frame.close();

    if (i % 8 === 0) {
      while (videoEncoder.encodeQueueSize > 10) {
        await new Promise((r) => setTimeout(r, 8));
      }
      const pct = Math.round(74 + (i / totalFrames) * 18);
      onProgress?.(pct, `Compositing frame ${i + 1} / ${totalFrames} (Veo + Subtitles + DBuy Outro)`);
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  await videoEncoder.flush();
  videoEncoder.close();
  if (videoError) throw videoError;

  if (canEncodeAac) {
    onProgress?.(93, 'Encoding English Voiceover & Auto-Ducked Beat (AAC)...');
    let audioError: Error | null = null;
    const audioEncoder = new AudioEncoderCtor({
      output: (chunk: any, meta: any) => {
        muxer.addAudioChunk(chunk, meta);
      },
      error: (err: any) => {
        audioError = err instanceof Error ? err : new Error(String(err));
      },
    });

    audioEncoder.configure({
      codec: 'mp4a.40.2',
      sampleRate: SAMPLE_RATE,
      numberOfChannels: CHANNELS,
      bitrate: 128_000,
    });

    const left = audioBuffer.getChannelData(0);
    const right = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : left;
    const chunkFrames = 1024;
    const totalSamples = audioBuffer.length;

    for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
      if (audioError) throw audioError;
      const count = Math.min(chunkFrames, totalSamples - offset);
      const planar = new Float32Array(count * CHANNELS);
      planar.set(left.subarray(offset, offset + count), 0);
      planar.set(right.subarray(offset, offset + count), count);

      const audioData = new AudioDataCtor({
        format: 'f32-planar',
        sampleRate: SAMPLE_RATE,
        numberOfFrames: count,
        numberOfChannels: CHANNELS,
        timestamp: Math.round((offset / SAMPLE_RATE) * 1_000_000),
        data: planar,
      });
      audioEncoder.encode(audioData);
      audioData.close();
    }

    await audioEncoder.flush();
    audioEncoder.close();
    if (audioError) throw audioError;
  }

  onProgress?.(97, 'Finalizing H.264 / AAC Commercial MP4...');
  muxer.finalize();
  return new Blob([target.buffer], { type: 'video/mp4' });
}

async function encodeCompositedWithMediaRecorder(
  canvas: HTMLCanvasElement,
  totalDurationSec: number,
  audioBuffer: AudioBuffer,
  drawFrameAt: (timeSec: number) => Promise<void>,
  onProgress?: (pct: number, detail: string) => void
): Promise<Blob> {
  const stream = canvas.captureStream(FPS);
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  let audioCtx: AudioContext | null = null;

  try {
    if (AudioCtx) {
      audioCtx = new AudioCtx({ sampleRate: SAMPLE_RATE });
      const dest = audioCtx.createMediaStreamDestination();
      const src = audioCtx.createBufferSource();
      src.buffer = audioBuffer;
      src.connect(dest);
      dest.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
      src.start();
    }
  } catch {
    // Continue even if live audio routing fails
  }

  const mimeCandidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm',
  ];
  const chosenMime =
    mimeCandidates.find(
      (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)
    ) || 'video/webm';

  const recorder = new MediaRecorder(stream, {
    mimeType: chosenMime,
    videoBitsPerSecond: 4_500_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stopped = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(
        new Blob(chunks, {
          type: chosenMime.startsWith('video/mp4') ? 'video/mp4' : 'video/webm',
        })
      );
    };
  });

  recorder.start(250);
  const startMs = performance.now();

  while (true) {
    const elapsedSec = (performance.now() - startMs) / 1000;
    if (elapsedSec >= totalDurationSec) {
      await drawFrameAt(totalDurationSec);
      break;
    }
    await drawFrameAt(elapsedSec);
    const pct = Math.round(74 + (elapsedSec / totalDurationSec) * 22);
    onProgress?.(pct, `Recording Veo Commercial (${elapsedSec.toFixed(1)}s / ${totalDurationSec.toFixed(1)}s)`);
    await new Promise((r) => setTimeout(r, 16));
  }

  recorder.stop();
  const blob = await stopped;
  if (audioCtx) {
    audioCtx.close().catch(() => {});
  }
  return blob;
}

/**
 * Step C — Combines the Google Veo AI Video clip with:
 * - English AI Voiceover (Gemini Studio TTS)
 * - Synced English Subtitle Captions
 * - Background Music Beat auto-ducked to 17% during speech
 * - Crisp 2.5-second DBuy Branded Outro Card (official blue shopping bag + white checkmark + "DBuy" + "Tech for a Better You" + www.dbuystore.com)
 */
export async function composeVeoCommercialVideo(
  params: {
    veoClip: VeoClipGenerationResult;
    product: Product;
    aspectRatio: CommercialAspectRatio;
    musicMood: CommercialMusicMood;
    scenes: CommercialScenePlan[];
    voiceoverScript: string;
    voiceoverAudioBase64?: string;
    priceBanner?: string;
    includeWebLinkOverlay?: boolean;
  },
  onProgress?: (progress: PromoVideoGenerationProgress) => void
): Promise<PromoVideoGenerationResult> {
  const aspectRatio: CommercialAspectRatio = params.aspectRatio === '16:9' ? '16:9' : '9:16';
  const width = aspectRatio === '16:9' ? 1280 : 1080;
  const height = aspectRatio === '16:9' ? 720 : 1920;

  onProgress?.({
    stage: 'audio',
    progressPct: 68,
    message: 'Decoding Veo Clip & Mixing Auto-Ducked Studio Audio (17% Bed)...',
    detail: params.voiceoverAudioBase64
      ? 'Layering English AI Voiceover + Studio Beat + 3s DBuy Outro Sting'
      : 'Synthesizing Studio Beat + Synced Captions + 3s DBuy Outro',
  });

  const { video, objectUrl, durationSec: veoRawDurationSec } = await loadVideoElementFromBlob(
    params.veoClip.blob
  );

  try {
    const introDurationSec = aspectRatio === '9:16' ? DBUY_INTRO_DURATION_SEC : 0;
    const voiceStartOffsetSec = DBUY_SHORTS_ENGINE_CONFIG.brand.voiceStartOffsetSec;
    const maxTotalSec = DBUY_SHORTS_ENGINE_CONFIG.voiceoverPacing.maxTotalVideoDurationSec;

    const initialAudio = await renderCommercialAudioMix({
      musicMood: params.musicMood,
      requestedDurationSec: introDurationSec + veoRawDurationSec + DBUY_OUTRO_DURATION_SEC,
      voiceoverAudioBase64: params.voiceoverAudioBase64,
      outroDurationSec: DBUY_OUTRO_DURATION_SEC,
      voiceStartOffsetSec,
    });

    // Guarantee narration finishes cleanly BEFORE the final 3.0s DBUY STORE outro starts
    const totalDurationSec = initialAudio.hasVoiceover
      ? Math.max(
          introDurationSec + veoRawDurationSec + DBUY_OUTRO_DURATION_SEC,
          Math.min(
            maxTotalSec,
            Math.ceil((voiceStartOffsetSec + initialAudio.voiceDurationSec + 0.35 + DBUY_OUTRO_DURATION_SEC) * 10) / 10
          )
        )
      : Math.max(
          introDurationSec + 7.5 + DBUY_OUTRO_DURATION_SEC,
          Math.min(18.0, introDurationSec + veoRawDurationSec + DBUY_OUTRO_DURATION_SEC)
        );

    const targetMainDurationSec = Math.max(
      introDurationSec + 4.5,
      Math.round((totalDurationSec - DBUY_OUTRO_DURATION_SEC) * 10) / 10
    );

    const finalAudio =
      Math.abs(initialAudio.finalDurationSec - totalDurationSec) > 0.15
        ? await renderCommercialAudioMix({
            musicMood: params.musicMood,
            requestedDurationSec: totalDurationSec,
            exactDurationSec: totalDurationSec,
            voiceoverAudioBase64: params.voiceoverAudioBase64,
            outroDurationSec: DBUY_OUTRO_DURATION_SEC,
            voiceStartOffsetSec,
          })
        : initialAudio;

    const captionBodySpanSec = Math.max(2.5, targetMainDurationSec - introDurationSec);
    const rawCaptions = buildSyncedCaptionTimeline(
      params.voiceoverScript,
      params.scenes,
      captionBodySpanSec
    );
    const captions = rawCaptions.map((c) => ({
      ...c,
      startSec: c.startSec + introDurationSec,
      endSec: c.endSec + introDurationSec,
    }));

    const formattedDefaultPrice =
      Number(params.product.price) > 0
        ? `Only $${(Math.round(Number(params.product.price) * 100) / 100).toFixed(
            Number.isInteger(Number(params.product.price)) ? 0 : 2
          )}`
        : '';
    const priceBannerText = sanitizeCommercialCopy(params.priceBanner ?? formattedDefaultPrice);
    const includeWebLink = params.includeWebLinkOverlay !== false;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.setAttribute('width', String(width));
    canvas.setAttribute('height', String(height));
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Failed to initialize 2D compositing canvas.');
    }

    const outroCrossfadeSec = 0.42;
    const drawFrameAt = async (t: number) => {
      ctx.fillStyle = '#0F0524';
      ctx.fillRect(0, 0, width, height);

      if (introDurationSec > 0 && t < introDurationSec) {
        renderWebsiteIntro(ctx, clamp(t / introDurationSec, 0, 1), width, height);
        return;
      }

      if (t < targetMainDurationSec) {
        const bodyElapsed = Math.max(0, t - introDurationSec);
        const maxSeek = Math.max(0.1, veoRawDurationSec - 0.04);
        let sourceTime = bodyElapsed;
        let zoom = 1;
        let panX = 0;

        // Smooth ping-pong palindrome playback when voiceover duration exceeds raw Veo clip length
        if (bodyElapsed > maxSeek) {
          const extraSec = bodyElapsed - maxSeek;
          const loopSpan = Math.max(1.2, maxSeek * 0.72);
          const cycle = extraSec / loopSpan;
          const segIdx = Math.floor(cycle);
          const frac = cycle - segIdx;
          const pingPong = segIdx % 2 === 0 ? 1 - frac : frac;
          sourceTime = (maxSeek - loopSpan) + pingPong * loopSpan;
          const bodyDur = Math.max(1, targetMainDurationSec - introDurationSec);
          const cutProgress = clamp(extraSec / Math.max(0.5, bodyDur - maxSeek), 0, 1);
          zoom = 1.06 + Math.sin(cutProgress * Math.PI) * 0.07;
          panX = Math.sin(cutProgress * Math.PI) * (width * 0.014);
        }

        await seekVideoToTime(video, sourceTime);
        drawCoverVideoFrame(ctx, video, width, height, zoom, panX);

        if (t - introDurationSec < 0.22) {
          const introFade = 1 - clamp((t - introDurationSec) / 0.22, 0, 1);
          ctx.fillStyle = `rgba(5, 11, 24, ${(introFade * 0.5).toFixed(3)})`;
          ctx.fillRect(0, 0, width, height);
        }

        renderVeoFrameOverlays(
          ctx,
          width,
          height,
          t,
          targetMainDurationSec,
          captions,
          includeWebLink
        );

        const timeBeforeOutro = targetMainDurationSec - t;
        if (timeBeforeOutro < outroCrossfadeSec) {
          const outroBlend = easeInOutCubic(1 - timeBeforeOutro / outroCrossfadeSec);
          if (aspectRatio === '9:16') {
            ctx.save();
            ctx.globalAlpha = outroBlend;
            renderWebsiteOutro(ctx, outroBlend * 0.1, width, height);
            ctx.restore();
          } else {
            renderDBuyBrandedOutroCard(
              ctx,
              width,
              height,
              outroBlend * 0.25,
              DBUY_OUTRO_DURATION_SEC,
              priceBannerText,
              outroBlend
            );
          }
        }
      } else {
        const outroT = clamp(t - targetMainDurationSec, 0, DBUY_OUTRO_DURATION_SEC);
        if (aspectRatio === '9:16') {
          renderWebsiteOutro(ctx, clamp(outroT / DBUY_OUTRO_DURATION_SEC, 0, 1), width, height);
        } else {
          renderDBuyBrandedOutroCard(
            ctx,
            width,
            height,
            outroT,
            DBUY_OUTRO_DURATION_SEC,
            priceBannerText,
            1
          );
        }
      }
    };

    onProgress?.({
      stage: 'rendering',
      progressPct: 73,
      message: `Compositing ${aspectRatio} Google Veo Video + ${DBUY_OUTRO_DURATION_SEC.toFixed(1)}s Purple Brand Outro...`,
      detail: `Encoding ${totalDurationSec.toFixed(1)}s MP4 (${width}×${height} @ ${FPS}fps)`,
    });

    let blob: Blob;
    let encoderUsed: 'webcodecs-mp4' | 'mediarecorder-fallback' = 'webcodecs-mp4';

    try {
      blob = await encodeCompositedWithWebCodecs(
        canvas,
        width,
        height,
        totalDurationSec,
        finalAudio.audioBuffer,
        drawFrameAt,
        (pct, detail) => {
          onProgress?.({
            stage: pct >= 92 ? 'encoding' : 'rendering',
            progressPct: pct,
            message:
              pct >= 92
                ? 'Finalizing H.264 / AAC Commercial MP4...'
                : `Compositing ${aspectRatio} Veo Commercial...`,
            detail,
          });
        }
      );
    } catch (webCodecsErr) {
      console.warn('[VEO-COMPOSITOR] WebCodecs unavailable, falling back to MediaRecorder:', webCodecsErr);
      encoderUsed = 'mediarecorder-fallback';
      blob = await encodeCompositedWithMediaRecorder(
        canvas,
        totalDurationSec,
        finalAudio.audioBuffer,
        drawFrameAt,
        (pct, detail) => {
          onProgress?.({
            stage: 'rendering',
            progressPct: pct,
            message: `Recording ${aspectRatio} Veo Commercial...`,
            detail,
          });
        }
      );
    }

    // Verify the final exported video Blob decodes real non-zero frames (prevents black screen!)
    await verifyPlayableVideoBlob(blob, 'Final Pro Commercial MP4');

    const safeSlug =
      sanitizeCommercialCopy(params.product.title || 'product')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'commercial';
    const ext = blob.type.includes('webm') ? 'webm' : 'mp4';

    const file = new File(
      [blob],
      `dbuy-veo-${safeSlug}-${aspectRatio.replace(':', 'x')}.${ext}`,
      { type: blob.type || 'video/mp4' }
    );

    onProgress?.({
      stage: 'done',
      progressPct: 100,
      message: `Google Veo Commercial Ready (${totalDurationSec.toFixed(1)}s ${aspectRatio})`,
      detail: `${(file.size / (1024 * 1024)).toFixed(2)} MB · ${params.veoClip.modelUsed} + ${
        finalAudio.hasVoiceover ? 'Voiceover (17% Duck)' : 'Studio Beat'
      } + 3s DBuy Outro`,
    });

    return {
      file,
      durationSec: totalDurationSec,
      width,
      height,
      aspectRatio,
      encoderUsed,
      hasVoiceover: finalAudio.hasVoiceover,
      autoDucked: finalAudio.autoDucked,
      engineUsed: 'google-veo',
      modelUsed: params.veoClip.modelUsed,
      hasBrandedOutro: true,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Wraps any generated 9:16 or 16:9 AI video clip (e.g. Kling AI Studio)
 * with the mandatory 2s 3D Kinetic "www.dbuystore.com" Intro + 2.8s Social CTA Outro.
 */
export async function wrapVideoClipWithDbuyIntroAndOutro(
  params: {
    clipUrlOrBlob: Blob | string;
    product: Product;
    aspectRatio?: CommercialAspectRatio;
    musicMood?: CommercialMusicMood;
    priceBanner?: string;
    includeWebLinkOverlay?: boolean;
  },
  onProgress?: (pct: number, message: string) => void
): Promise<PromoVideoGenerationResult> {
  const aspectRatio: CommercialAspectRatio = params.aspectRatio === '16:9' ? '16:9' : '9:16';
  const width = aspectRatio === '16:9' ? 1280 : 1080;
  const height = aspectRatio === '16:9' ? 720 : 1920;

  onProgress?.(10, 'Downloading AI video clip for 3.0s DBUY STORE branding...');
  let clipBlob: Blob;
  if (params.clipUrlOrBlob instanceof Blob) {
    clipBlob = params.clipUrlOrBlob;
  } else {
    const res = await fetch(params.clipUrlOrBlob);
    if (!res.ok) {
      throw new Error(`Failed to fetch AI video clip (HTTP ${res.status}).`);
    }
    clipBlob = await res.blob();
  }

  await verifyPlayableVideoBlob(clipBlob, 'AI video clip');
  const { video, objectUrl, durationSec: clipDur } = await loadVideoElementFromBlob(clipBlob);

  try {
    const introDurationSec = aspectRatio === '9:16' ? DBUY_INTRO_DURATION_SEC : 0;
    const totalDurationSec = Math.round((introDurationSec + clipDur + DBUY_OUTRO_DURATION_SEC) * 10) / 10;
    const targetMainDurationSec = introDurationSec + clipDur;

    onProgress?.(25, 'Synthesizing studio audio track + 3.0s outro sting...');
    const { audioBuffer } = await renderCommercialAudioMix({
      musicMood: params.musicMood || 'luxury_ambient',
      requestedDurationSec: totalDurationSec,
      exactDurationSec: totalDurationSec,
      outroDurationSec: DBUY_OUTRO_DURATION_SEC,
      voiceStartOffsetSec: DBUY_SHORTS_ENGINE_CONFIG.brand.voiceStartOffsetSec,
    });

    const formattedDefaultPrice =
      Number(params.product.price) > 0
        ? `Only $${(Math.round(Number(params.product.price) * 100) / 100).toFixed(
            Number.isInteger(Number(params.product.price)) ? 0 : 2
          )}`
        : '';
    const priceBannerText = sanitizeCommercialCopy(params.priceBanner ?? formattedDefaultPrice);
    const includeWebLink = params.includeWebLinkOverlay !== false;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.setAttribute('width', String(width));
    canvas.setAttribute('height', String(height));
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Failed to initialize 2D canvas for video wrapping.');

    const drawFrameAt = async (t: number) => {
      ctx.fillStyle = '#0F0524';
      ctx.fillRect(0, 0, width, height);

      if (introDurationSec > 0 && t < introDurationSec) {
        renderWebsiteIntro(ctx, clamp(t / introDurationSec, 0, 1), width, height);
        return;
      }

      if (t < targetMainDurationSec) {
        const clipTime = clamp(t - introDurationSec, 0, Math.max(0.05, clipDur - 0.03));
        await seekVideoToTime(video, clipTime);
        drawCoverVideoFrame(ctx, video, width, height, 1, 0);

        if (includeWebLink) {
          ctx.save();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = `700 ${aspectRatio === '9:16' ? 18 : 15}px Inter, sans-serif`;
          ctx.fillStyle = 'rgba(241, 245, 249, 0.9)';
          ctx.shadowColor = 'rgba(2, 6, 16, 0.85)';
          ctx.shadowBlur = 10;
          const webY = aspectRatio === '9:16' ? Math.round(height * 0.81) : height - 34;
          ctx.fillText('www.dbuystore.com', width / 2, webY);
          ctx.restore();
        }
      } else {
        const outroT = clamp(t - targetMainDurationSec, 0, DBUY_OUTRO_DURATION_SEC);
        if (aspectRatio === '9:16') {
          renderWebsiteOutro(ctx, clamp(outroT / DBUY_OUTRO_DURATION_SEC, 0, 1), width, height);
        } else {
          renderDBuyBrandedOutroCard(
            ctx,
            width,
            height,
            outroT,
            DBUY_OUTRO_DURATION_SEC,
            priceBannerText,
            1
          );
        }
      }
    };

    let blob: Blob;
    let encoderUsed: 'webcodecs-mp4' | 'mediarecorder-fallback' = 'webcodecs-mp4';
    try {
      blob = await encodeCompositedWithWebCodecs(
        canvas,
        width,
        height,
        totalDurationSec,
        audioBuffer,
        drawFrameAt,
        (pct, detail) => onProgress?.(pct, detail)
      );
    } catch {
      encoderUsed = 'mediarecorder-fallback';
      blob = await encodeCompositedWithMediaRecorder(
        canvas,
        totalDurationSec,
        audioBuffer,
        drawFrameAt,
        (pct, detail) => onProgress?.(pct, detail)
      );
    }

    const safeSlug =
      sanitizeCommercialCopy(params.product.title || 'product')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'kling-promo';
    const ext = blob.type.includes('webm') ? 'webm' : 'mp4';
    const file = new File([blob], `dbuy-kling-${safeSlug}-${aspectRatio.replace(':', 'x')}.${ext}`, {
      type: blob.type || 'video/mp4',
    });

    onProgress?.(100, 'Branded AI Promo Video Ready!');
    return {
      file,
      durationSec: totalDurationSec,
      width,
      height,
      aspectRatio,
      encoderUsed,
      hasVoiceover: false,
      autoDucked: false,
      hasBrandedOutro: true,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

// ============================================================================
// Commercial Video Ad Pipeline — Config, Pacing Calculator & Storyboards
// ============================================================================

/**
 * PLUGGABLE ENGINE CONFIGURATION FOR DBUY STORE (www.dbuystore.com)
 * ----------------------------------------------------------------------------
 * Customize brand identity, 3.0s outro timing, purple studio spotlight palette,
 * and calm voiceover pacing parameters in one place across Standard (Canvas/WebGL),
 * Google Veo, Kling Wrapper, and 9:16 Cover generation workflows.
 */
export const DBUY_SHORTS_ENGINE_CONFIG = {
  brand: {
    brandName: 'DBUY STORE',
    websiteUrl: 'www.dbuystore.com',
    youtubeHandle: '@DbuyStore',
    socialHandles: {
      tiktok: '@dbuy.store',
      instagram: '@dbuy.store',
      facebook: 'DbuyStore',
    },
    tagline: 'Tech for a Better You',
    subscribeCtaLabel: 'SUBSCRIBE FOR MORE DEALS',
    // Immediate Opening Hook at t=0 (disable pre-hook dark intro card)
    enableOpeningIntroCard: false,
    introDurationSec: 0,
    // Final 3.0 seconds dedicated to DBUY STORE brand outro + subscribe CTA
    outroDurationSec: 3.0,
    // Gentle lead-in before voiceover begins so first syllable never clips
    voiceStartOffsetSec: 0.25,
  },
  voiceoverPacing: {
    // Calm, authoritative commercial pace (~0.88x–0.92x) so narration never rushes
    targetRate: 0.90,
    minRate: 0.88,
    maxRate: 0.92,
    rateByTone: {
      calm_luxury: 0.88,
      friendly: 0.90,
      energetic: 0.92,
    } as Record<'energetic' | 'calm_luxury' | 'friendly', number>,
    // Average clear English studio speech cadence at 1.0x before applying pace rate
    wordsPerSecAt1x: 2.38,
    sentencePauseSec: 0.36,
    commaPauseSec: 0.16,
    sceneTailBufferSec: 0.28,
    minSceneDurationSec: 2.4,
    maxSceneDurationSec: 8.5,
    maxTotalVideoDurationSec: 28.0,
  },
  purpleStudioPalette: {
    bgTop: '#1A0738',
    bgMid: '#4C1D95',
    bgUpperGlow: '#7C3AED',
    bgFloor: '#0F0524',
    spotlightBeam: 'rgba(233, 213, 255, 0.26)',
    podiumRimTop: '#F8FAFC',
    podiumRimMid: '#A78BFA',
    podiumBase: '#2E1065',
    neonRing: 'rgba(196, 181, 253, 0.82)',
    accentGold: '#FACC15',
    accentGoldDeep: '#F59E0B',
    headlineWhite: '#FFFFFF',
    badgeRedTop: '#EF4444',
    badgeRedBottom: '#DC2626',
    glassCardBg: 'rgba(22, 11, 46, 0.80)',
    glassCardBorder: 'rgba(216, 180, 254, 0.42)',
  },
  visualRules: {
    stripSourceTextAndWatermarks: false,
    use3dFloatingProduct: true,
    enableSpotlightBeams: true,
    enablePodiumRings: true,
  },
} as const;

export type CommercialAspectRatio = '9:16' | '16:9';

export type CommercialVisualTheme =
  | 'minimalist_studio'
  | 'lifestyle_home'
  | 'tech_modern';

export type CommercialVoiceTone = 'energetic' | 'calm_luxury' | 'friendly';

export type CommercialVoiceAccent = 'us' | 'uk';

export type CommercialMusicMood =
  | 'upbeat_tech'
  | 'modern_corporate'
  | 'chill_lofi'
  | 'luxury_ambient';

export type CommercialSceneRole = 'hook' | 'showcase' | 'benefit' | 'cta';

export type CommercialMotionStyle =
  | 'whip_pan'
  | 'tilt_3d'
  | 'zoom_punch'
  | 'light_sweep'
  | 'parallax_float'
  | 'dof_blur_whip';

export type CommercialResolutionPreset = '1080p' | '720p';

export interface CommercialScenePlan {
  sceneNumber: number;
  role: CommercialSceneRole;
  roleLabel: string;
  durationSec: number;
  headline: string;
  subheadline: string;
  calloutBadge?: string;
  specDetail?: string;
  highlightWord?: string;
  voiceoverLine: string;
  voiceover?: string;
  visualPrompt: string;
  negativePrompt: string;
  motionStyle?: CommercialMotionStyle;
  cameraChoreography?: string;
  cameraMotion:
    | CommercialMotionStyle
    | 'slow_zoom_in'
    | 'smooth_pan_right'
    | 'gentle_orbit'
    | 'macro_reveal'
    | 'parallax_float'
    | 'dof_blur_whip';
}

export type ImageFocusPart =
  | 'hero_360'
  | 'texture'
  | 'hardware_zipper'
  | 'interior_capacity'
  | 'clutter';

export interface CommercialImageAuditItem {
  index: number;
  hasPersonOrModel: boolean;
  hasInfographicTextOrCollage: boolean;
  cleanScore: number;
  subjectBox?: [number, number, number, number];
  focusPart?: ImageFocusPart;
}

export interface CommercialVideoPlan {
  scenes: CommercialScenePlan[];
  fullVoiceoverScript: string;
  combinedActionPrompt: string;
  wordCount: number;
  estimatedDurationSec: number;
  visualTheme: CommercialVisualTheme;
  aspectRatio: CommercialAspectRatio;
  voiceTone: CommercialVoiceTone;
  musicMood: CommercialMusicMood;
  recommendedMusicMood?: CommercialMusicMood;
  mandatoryStyleModifiers: string;
  negativePrompt: string;
  modelUsed?: string;
  accentColorHex?: string;
  imageAudit?: CommercialImageAuditItem[];
}

export interface CommercialVoiceoverResult {
  audioBase64: string;
  mimeType: string;
  voiceName: string;
  voiceTone: CommercialVoiceTone;
  accent: CommercialVoiceAccent;
  wordCount: number;
}

export const COMMERCIAL_MOTION_STYLE_OPTIONS: Array<{
  value: CommercialMotionStyle;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    value: 'zoom_punch',
    label: 'Fast Zoom-Punch',
    shortLabel: 'Zoom-Punch',
    description: 'High-impact cubic-bezier spring punch-in with beat shockwave',
  },
  {
    value: 'whip_pan',
    label: 'Whip-Pan Snap',
    shortLabel: 'Whip-Pan',
    description: 'Snappy directional whip-slide with velocity motion streaks',
  },
  {
    value: 'tilt_3d',
    label: '3D Perspective Tilt',
    shortLabel: '3D Tilt',
    description: 'Floating 2.5D card tilt with dynamic depth shadow & rim light',
  },
  {
    value: 'light_sweep',
    label: 'Studio Light Sweep',
    shortLabel: 'Light Sweep',
    description: 'Volumetric specular light beam gliding across product finish',
  },
];

export const COMMERCIAL_RESOLUTION_OPTIONS: Array<{
  value: CommercialResolutionPreset;
  label: string;
  shortLabel: string;
  verticalDims: string;
  landscapeDims: string;
}> = [
  {
    value: '1080p',
    label: '1080p Full HD · 60fps',
    shortLabel: '1080p · 60fps',
    verticalDims: '1080×1920',
    landscapeDims: '1920×1080',
  },
  {
    value: '720p',
    label: '720p Fast HD · 60fps',
    shortLabel: '720p · 60fps',
    verticalDims: '720×1280',
    landscapeDims: '1280×720',
  },
];

export function normalizeMotionStyle(
  raw?: string,
  sceneIndex = 0
): CommercialMotionStyle {
  const val = (raw || '').trim().toLowerCase();
  if (val === 'dof_blur_whip') return 'dof_blur_whip';
  if (val === 'parallax_float') return 'parallax_float';
  if (val === 'whip_pan' || val === 'smooth_pan_right') return 'whip_pan';
  if (val === 'tilt_3d' || val === 'gentle_orbit') return 'tilt_3d';
  if (val === 'zoom_punch' || val === 'slow_zoom_in') return 'zoom_punch';
  if (val === 'light_sweep' || val === 'macro_reveal') return 'light_sweep';
  const cycle: CommercialMotionStyle[] = [
    'tilt_3d',
    'light_sweep',
    'parallax_float',
    'dof_blur_whip',
    'zoom_punch',
  ];
  return cycle[sceneIndex % cycle.length];
}

export const MANDATORY_STYLE_MODIFIERS =
  'isolated photorealistic 3D product hovering cleanly over a glowing silver-and-white circular pedestal inside a vibrant deep-purple and royal-violet studio backdrop (#2E1065 to #6D28D9), overhead volumetric spotlight beams, soft bokeh particles, crisp specular rim lighting, smooth weightless floating physics, 60fps commercial finish, zero people, zero human models, zero hands, zero 2D picture frames, zero flat cards or collages, zero source photo text overlays, zero watermarks';

export const ENFORCED_NEGATIVE_PROMPT =
  'people, person, human model, hands, faces, silhouettes of people, gloomy dark black background, 2D picture frame, flat photo card, collage, split-screen boxes, source text overlays, stickers, callout arrows, subtitles, captions, on-screen text, letters, words, watermarks, logos, digital stamps, static slideshow, frozen still frame, distorted product geometry, cluttered background, blurry, low quality';

export const COMMERCIAL_ASPECT_RATIO_OPTIONS: Array<{
  value: CommercialAspectRatio;
  label: string;
  shortLabel: string;
  dimensions: string;
  width: number;
  height: number;
}> = [
  {
    value: '9:16',
    label: '9:16 Vertical (Reels / TikTok / Shorts)',
    shortLabel: '9:16 Vertical',
    dimensions: '1080×1920',
    width: 1080,
    height: 1920,
  },
  {
    value: '16:9',
    label: '16:9 Widescreen (YouTube / Website)',
    shortLabel: '16:9 Landscape',
    dimensions: '1920×1080',
    width: 1920,
    height: 1080,
  },
];

export const COMMERCIAL_VISUAL_THEME_OPTIONS: Array<{
  value: CommercialVisualTheme;
  label: string;
  description: string;
}> = [
  {
    value: 'minimalist_studio',
    label: 'Minimalist Studio',
    description: 'Clean soft commercial studio lighting, distraction-free backdrop',
  },
  {
    value: 'lifestyle_home',
    label: 'Warm Soft Studio',
    description: 'Warm diffused studio key light with subtle alabaster depth',
  },
  {
    value: 'tech_modern',
    label: 'Dark Sleek Studio',
    description: 'Refined dark architectural studio lighting with soft rim highlights',
  },
];

export const COMMERCIAL_VOICE_TONE_OPTIONS: Array<{
  value: CommercialVoiceTone;
  label: string;
  description: string;
  voiceName: string;
}> = [
  {
    value: 'friendly',
    label: 'Warm & Professional',
    description: 'Natural, warm, trustworthy product showcase narration',
    voiceName: 'Kore',
  },
  {
    value: 'energetic',
    label: 'Crisp & Upbeat',
    description: 'Clear, confident, engaging social feed pacing',
    voiceName: 'Puck',
  },
  {
    value: 'calm_luxury',
    label: 'Calm & Refined',
    description: 'Composed, smooth, flagship brand delivery',
    voiceName: 'Charon',
  },
];

export const COMMERCIAL_VOICE_ACCENT_OPTIONS: Array<{
  value: CommercialVoiceAccent;
  label: string;
}> = [
  { value: 'us', label: 'US English' },
  { value: 'uk', label: 'UK English' },
];

export const COMMERCIAL_MUSIC_MOOD_OPTIONS: Array<{
  value: CommercialMusicMood;
  label: string;
  description: string;
}> = [
  {
    value: 'upbeat_tech',
    label: 'Upbeat Tech',
    description: 'Modern crisp synths & clean driving rhythm (118 BPM)',
  },
  {
    value: 'modern_corporate',
    label: 'Modern Corporate',
    description: 'Polished uplifting piano pads & confident groove (108 BPM)',
  },
  {
    value: 'chill_lofi',
    label: 'Chill Lo-Fi',
    description: 'Warm Rhodes chords & relaxed studio groove (86 BPM)',
  },
  {
    value: 'luxury_ambient',
    label: 'Luxury Ambient',
    description: 'Airy cinematic studio pads & refined sub-swell (76 BPM)',
  },
];

/**
 * Strips emojis, hashtags, URLs, markdown symbols, and erratic punctuation
 * so both TTS narration and on-screen commercial copy stay natural and clean.
 */
export function sanitizeCommercialCopy(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/#[\p{L}\p{N}_-]+/gu, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(
      /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{200D}]/gu,
      ' '
    )
    .replace(/[*_`~|>•▪●◆►]/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Strict negative-constraint sanitizer for spoken voiceover text:
 * - Strips meta-instructions, prompt rules, style descriptions, and voice/accent mentions
 * - Strips technical SKUs, model codes, dimensions, shipping/warranty boilerplate, and raw bullets
 */
export function sanitizeSpokenVoiceoverScript(raw: string): string {
  let text = sanitizeCommercialCopy(raw || '');
  if (!text) return '';

  // Remove any introductory commentary prefix ending with a colon if it mentions meta-terms
  text = text.replace(
    /^(?:here\s+is|sure|certainly|below\s+is)?[^.!?\n]{0,120}\b(?:script|voiceover|voice-over|narration|commercial|english|lighting|prompt|audio)\b[^.!?\n]{0,60}:\s*/gi,
    ''
  );

  // Remove common meta-instructions / LLM commentary prefixes & banned meta terms
  text = text
    .replace(/^(here\s+is|sure,?|certainly,?|voiceover\s*script\s*:|script\s*:|narration\s*:)\s*/gi, '')
    .replace(/\b(read\s+the\s+following(\s+[\w\s]+)?\s+verbatim\s*:?)/gi, ' ')
    .replace(/\b(speak\s+naturally\s+at\s+[\w\s]+pace)\b/gi, ' ')
    .replace(/\b(american\s+english|british\s+english|uk\s+english|us\s+english)\b/gi, ' ')
    .replace(/\b(voiceover|voice-over|studio\s+lighting|commercial|meta-instructions?|prompt\s+rules?|style\s+descriptions?|voice\s+types?|broadcast\s+pace|announcer|narrator)\b/gi, ' ');

  // Remove SKUs, part numbers, dimensions, weights, electrical specs, and shipping boilerplate
  text = text
    .replace(/\b(sku|asin|isbn|upc|ean|mpn|model\s*(no\.?|number|#)?)\s*[:#-]?\s*[a-z0-9-]{3,}/gi, ' ')
    .replace(/\b\d+(?:\.\d+)?\s*[x×]\s*\d+(?:\.\d+)?(?:\s*[x×]\s*\d+(?:\.\d+)?)?\s*(?:cm|mm|m|in|inch|inches|ft|px)?\b/gi, ' ')
    .replace(/\b\d+(?:\.\d+)?\s*(?:cm|mm|kg|lbs?|oz|mah|wh|hz|khz|ghz|watts?|volts?)\b/gi, ' ')
    .replace(/\b(free\s+shipping|fast\s+shipping|worldwide\s+shipping|ships\s+within\s+\d+\s+\w+|express\s+delivery|cash\s+on\s+delivery|warranty\s+included)\b/gi, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ');

  text = text
    .replace(/\s+([.,!?;:])/g, '$1')
    .replace(/([—–-])\s*([.,!?])/g, '$2')
    .replace(/\s+/g, ' ')
    .trim();

  return text;
}

export function countWords(text: string): number {
  const cleaned = sanitizeCommercialCopy(text);
  if (!cleaned) return 0;
  return cleaned
    .split(/\s+/)
    .filter((token) => Boolean(token) && !/^[—–-]+$/.test(token)).length;
}

/**
 * Extracts a short, natural, speakable core product name from long marketplace titles
 * (removing SKUs, dimensions, parenthetical specs, and trailing pipe/comma spec lists).
 */
export function extractSpeakableProductName(title: string): string {
  const cleaned = sanitizeSpokenVoiceoverScript(title || '');
  if (!cleaned) return 'this product';
  const beforeDelimiter = cleaned.split(/\s*[|,;(/]\s*/)[0].trim();
  const words = beforeDelimiter.split(/\s+/).filter(Boolean);
  return words.slice(0, 4).join(' ') || 'this product';
}

/**
 * Extracts distinctive non-trivial keywords from a product title so we can
 * verify that generated voiceover copy explicitly references the exact product.
 */
export function extractProductDistinctiveKeywords(title: string): string[] {
  const stopWords = new Set([
    'with', 'and', 'for', 'the', 'pro', 'plus', 'mini', 'max', 'ultra',
    'new', 'best', 'set', 'kit', 'pack', 'pcs', 'piece', 'inch',
  ]);
  const tokens = sanitizeCommercialCopy(title)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !stopWords.has(t));
  return Array.from(new Set(tokens));
}

export function verifyVoiceoverBindsProduct(
  script: string,
  productTitle: string,
  productContext = ''
): boolean {
  const lowerScript = sanitizeCommercialCopy(script).toLowerCase();
  const cleanTitle = sanitizeCommercialCopy(productTitle).toLowerCase();
  if (!lowerScript || !cleanTitle) return false;
  if (lowerScript.includes(cleanTitle)) return true;

  const titleKeywords = extractProductDistinctiveKeywords(productTitle);
  if (titleKeywords.length === 0) return true;
  if (titleKeywords.some((kw) => lowerScript.includes(kw))) return true;

  if (productContext) {
    const contextKeywords = extractProductDistinctiveKeywords(productContext);
    const contextMatches = contextKeywords.filter((kw) => lowerScript.includes(kw)).length;
    if (contextMatches >= 2) return true;
  }

  return false;
}

export function getSpeakingRateForTone(tone: CommercialVoiceTone = 'friendly'): number {
  const rate = DBUY_SHORTS_ENGINE_CONFIG.voiceoverPacing.rateByTone[tone] ?? DBUY_SHORTS_ENGINE_CONFIG.voiceoverPacing.targetRate;
  return Math.max(
    DBUY_SHORTS_ENGINE_CONFIG.voiceoverPacing.minRate,
    Math.min(DBUY_SHORTS_ENGINE_CONFIG.voiceoverPacing.maxRate, rate)
  );
}

/**
 * Estimates calm, unhurried narration duration in seconds (~0.88x–0.92x commercial pace)
 * factoring in word count, longer polysyllabic words, comma breaths, and sentence pauses.
 */
export function estimateSpeechDurationSec(
  text: string,
  paceRate: number = DBUY_SHORTS_ENGINE_CONFIG.voiceoverPacing.targetRate
): number {
  const cleaned = sanitizeSpokenVoiceoverScript(text || '');
  if (!cleaned) return 0;

  const rate = Math.max(
    DBUY_SHORTS_ENGINE_CONFIG.voiceoverPacing.minRate,
    Math.min(DBUY_SHORTS_ENGINE_CONFIG.voiceoverPacing.maxRate, paceRate || 0.9)
  );
  const words = cleaned
    .split(/\s+/)
    .filter((token) => Boolean(token) && !/^[—–-]+$/.test(token));
  if (words.length === 0) return 0;

  // Polysyllabic / longer product words naturally take slightly longer to articulate cleanly
  const weightedWordCount = words.reduce((acc, word) => {
    const bare = word.replace(/[^a-z0-9]/gi, '');
    if (bare.length >= 10) return acc + 1.38;
    if (bare.length >= 7) return acc + 1.18;
    if (bare.length <= 2) return acc + 0.78;
    return acc + 1.0;
  }, 0);

  const sentenceCount = Math.max(0, (cleaned.match(/[.!?]+/g) || []).length - 1);
  const commaCount = (cleaned.match(/[,;:—–]/g) || []).length;

  const wordsPerSec = DBUY_SHORTS_ENGINE_CONFIG.voiceoverPacing.wordsPerSecAt1x * rate;
  const speechSec = weightedWordCount / Math.max(1.2, wordsPerSec);
  const pauseSec =
    sentenceCount * DBUY_SHORTS_ENGINE_CONFIG.voiceoverPacing.sentencePauseSec +
    commaCount * DBUY_SHORTS_ENGINE_CONFIG.voiceoverPacing.commaPauseSec;

  return Math.round((speechSec + pauseSec + 0.24) * 10) / 10;
}

export interface VoiceoverPacingPlan {
  speakingRate: number;
  estimatedVoiceSec: number;
  introDurationSec: number;
  voiceStartOffsetSec: number;
  bodyDurationSec: number;
  outroDurationSec: number;
  totalDurationSec: number;
  sceneDurationsSec: number[];
}

/**
 * Dynamically allocates per-scene durations from each scene's spoken voiceover line
 * (and actual decoded AudioBuffer duration when available) so narration never rushes or clips.
 */
export function allocateSceneDurationsFromVoiceover(
  scenes: CommercialScenePlan[],
  fullScript?: string,
  options?: {
    voiceTone?: CommercialVoiceTone;
    actualVoiceDurationSec?: number;
  }
): CommercialScenePlan[] {
  if (!Array.isArray(scenes) || scenes.length === 0) return [];
  const rate = getSpeakingRateForTone(options?.voiceTone || 'friendly');
  const cfg = DBUY_SHORTS_ENGINE_CONFIG.voiceoverPacing;
  const fallbackSentences = sanitizeSpokenVoiceoverScript(fullScript || '')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const rawDurations = scenes.map((scene, idx) => {
    const line =
      sanitizeSpokenVoiceoverScript(scene.voiceoverLine || scene.voiceover || '') ||
      fallbackSentences[idx] ||
      '';
    const speechDur = estimateSpeechDurationSec(line, rate);
    const padded = speechDur > 0 ? speechDur + cfg.sceneTailBufferSec : Math.max(cfg.minSceneDurationSec, Number(scene.durationSec) || 2.8);
    return Math.max(cfg.minSceneDurationSec, Math.min(cfg.maxSceneDurationSec, padded));
  });

  const sumRaw = rawDurations.reduce((a, b) => a + b, 0);
  let targetBodySum = sumRaw;
  if (typeof options?.actualVoiceDurationSec === 'number' && options.actualVoiceDurationSec > 0.5) {
    // Give spoken audio extra tail margin so narration finishes crisply before the final 3.0s outro
    const desiredMin = options.actualVoiceDurationSec + cfg.sceneTailBufferSec * 1.4;
    targetBodySum = Math.max(sumRaw, desiredMin);
  }

  const scale = sumRaw > 0 ? targetBodySum / sumRaw : 1;
  return scenes.map((scene, idx) => {
    const scaled = Math.round(rawDurations[idx] * scale * 10) / 10;
    return {
      ...scene,
      durationSec: Math.max(cfg.minSceneDurationSec, scaled),
    };
  });
}

/**
 * Full pacing calculator returning coordinated Opening Hook, Middle Product Value,
 * Voiceover offset, and Final 3.0s DBUY STORE Outro bounds.
 */
export function calculateVoiceoverPacing(params: {
  script?: string;
  scenes?: CommercialScenePlan[];
  voiceTone?: CommercialVoiceTone;
  actualVoiceDurationSec?: number;
  outroDurationSec?: number;
  introDurationSec?: number;
  voiceStartOffsetSec?: number;
}): VoiceoverPacingPlan {
  const speakingRate = getSpeakingRateForTone(params.voiceTone || 'friendly');
  const introDurationSec = params.introDurationSec ?? DBUY_SHORTS_ENGINE_CONFIG.brand.introDurationSec;
  const outroDurationSec = params.outroDurationSec ?? DBUY_SHORTS_ENGINE_CONFIG.brand.outroDurationSec;
  const voiceStartOffsetSec = params.voiceStartOffsetSec ?? DBUY_SHORTS_ENGINE_CONFIG.brand.voiceStartOffsetSec;

  const timedScenes =
    params.scenes && params.scenes.length > 0
      ? allocateSceneDurationsFromVoiceover(params.scenes, params.script, {
          voiceTone: params.voiceTone,
          actualVoiceDurationSec: params.actualVoiceDurationSec,
        })
      : [];

  const estimatedFromScript = estimateSpeechDurationSec(params.script || '', speakingRate);
  const estimatedVoiceSec =
    typeof params.actualVoiceDurationSec === 'number' && params.actualVoiceDurationSec > 0.5
      ? Math.round(params.actualVoiceDurationSec * 10) / 10
      : estimatedFromScript;

  const sceneDurationsSec = timedScenes.map((s) => s.durationSec);
  const scenesSum = sceneDurationsSec.reduce((a, b) => a + b, 0);
  const minVoiceWindow =
    estimatedVoiceSec > 0
      ? Math.max(0.5, voiceStartOffsetSec + estimatedVoiceSec + DBUY_SHORTS_ENGINE_CONFIG.voiceoverPacing.sceneTailBufferSec - introDurationSec)
      : 6.5;

  const bodyDurationSec = Math.round(Math.max(6.5, scenesSum, minVoiceWindow) * 10) / 10;
  const totalDurationSec = Math.min(
    DBUY_SHORTS_ENGINE_CONFIG.voiceoverPacing.maxTotalVideoDurationSec,
    Math.round((introDurationSec + bodyDurationSec + outroDurationSec) * 10) / 10
  );

  return {
    speakingRate,
    estimatedVoiceSec,
    introDurationSec,
    voiceStartOffsetSec,
    bodyDurationSec,
    outroDurationSec,
    totalDurationSec,
    sceneDurationsSec,
  };
}

export const SUBSCRIBE_CTA_VOICEOVER =
  'Subscribe to our channel and visit www.dbuystore.com to shop yours today!';

/**
 * Builds a calm, structured commercial voiceover script
 * (Opening Hook -> Middle Value & Features -> Final 3s Subscribe & www.dbuystore.com CTA)
 * with crisp sentence boundaries so TTS never rushes or clips.
 */
export function buildProductBoundInitialScript(product: {
  title?: string;
  description?: string;
  features?: string[];
  price?: number;
}): string {
  const shortName = extractSpeakableProductName(product.title || 'this product');
  const rawFeatures = Array.isArray(product.features)
    ? product.features.map((f) => sanitizeSpokenVoiceoverScript(String(f || ''))).filter(Boolean)
    : [];
  const descSentence = sanitizeSpokenVoiceoverScript(
    String(product.description || '').split(/[.!?]/)[0] || ''
  );

  const primaryBenefit = (rawFeatures[0] || descSentence || 'effortless everyday performance')
    .replace(/^[-–—:\s]+/, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8)
    .join(' ')
    .replace(/[.,;:!?]+$/, '');

  const secondaryBenefit = (rawFeatures[1] || 'compact portable power built for fast results')
    .replace(/^[-–—:\s]+/, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8)
    .join(' ')
    .replace(/[.,;:!?]+$/, '');

  const lowerPrimary = primaryBenefit
    ? `${primaryBenefit.charAt(0).toLowerCase()}${primaryBenefit.slice(1)}`
    : 'effortless everyday performance';
  const lowerSecondary = secondaryBenefit
    ? `${secondaryBenefit.charAt(0).toLowerCase()}${secondaryBenefit.slice(1)}`
    : 'compact portable power built for fast results';

  const candidate = sanitizeSpokenVoiceoverScript(
    `Meet ${shortName}. Built for ${lowerPrimary}. Featuring ${lowerSecondary} for effortless results. ${SUBSCRIBE_CTA_VOICEOVER}`
  );
  if (countWords(candidate) <= 44) {
    return candidate;
  }
  return sanitizeSpokenVoiceoverScript(
    `Meet ${shortName}. Built for ${lowerPrimary}. Designed for effortless daily performance. ${SUBSCRIBE_CTA_VOICEOVER}`
  );
}

/**
 * Enforces clean 10–15 second commercial voiceover rules synced to the 3s outro:
 * - Sanitized of all meta-instructions, accents, SKUs, dimensions, shipping terms
 * - Keeps body concise (1–3 sentences, max 30 words) and always closes with SUBSCRIBE_CTA_VOICEOVER
 */
export function enforceShortVoiceoverScript(
  rawScript: string,
  product: { title?: string; description?: string; features?: string[] }
): string {
  const cleaned = sanitizeSpokenVoiceoverScript(rawScript);
  if (!cleaned) {
    return buildProductBoundInitialScript(product);
  }

  const allSentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const bodySentences = allSentences.filter((s, idx) => {
    const isLast = idx === allSentences.length - 1;
    if (!isLast) return true;
    const lower = s.toLowerCase();
    if (lower.includes('subscribe to our channel') || lower.includes('www.dbuystore.com')) {
      return false;
    }
    if (/^(?:order|grab|get|shop)\s+yours\b.*\bdbuy\s*store\b/i.test(lower)) {
      return false;
    }
    return true;
  });

  let bodyText = bodySentences.slice(0, 3).join(' ').trim();

  if (countWords(bodyText) > 30) {
    const tokens = bodyText
      .split(/\s+/)
      .filter((t) => Boolean(t) && !/^[—–-]+$/.test(t));
    const trailingStop = new Set(['for', 'and', 'or', 'with', 'the', 'a', 'an', 'to', 'of', 'in', 'on']);
    let kept = tokens.slice(0, 28);
    while (
      kept.length > 8 &&
      trailingStop.has(kept[kept.length - 1].toLowerCase().replace(/[.,;:!?]+$/, ''))
    ) {
      kept.pop();
    }
    bodyText = kept.join(' ').replace(/[,.;:!?—–-]+$/, '');
  }

  if (bodyText && !/[.!?]$/.test(bodyText)) {
    bodyText = `${bodyText}.`;
  }

  const joined = bodyText
    ? `${bodyText} ${SUBSCRIBE_CTA_VOICEOVER}`
    : buildProductBoundInitialScript(product);

  const productContext = [
    product.description || '',
    ...(Array.isArray(product.features) ? product.features : []),
  ].join(' ');

  if (countWords(joined) < 6 || !verifyVoiceoverBindsProduct(joined, product.title || '', productContext)) {
    return buildProductBoundInitialScript(product);
  }

  return joined;
}

/**
 * Visual Prompt Optimizer for Google Veo Image-to-Video Commercial Generation:
 * - Transforms static product photography into live-action cinematic motion
 * - Realistic physics, sweeping commercial studio lighting, lifestyle dynamics
 * - Strictly avoids static Ken Burns zoom/slideshow appearance
 */
export function optimizeCommercialVisualPrompt(
  rawPrompt: string,
  visualTheme: CommercialVisualTheme,
  productTitle?: string
): string {
  let cleaned = sanitizeCommercialCopy(rawPrompt || '');

  const blockedPatterns: Array<[RegExp, string]> = [
    [/(?<!\bno\s)(?<!\bzero\s)(?<!\bavoid\s)\b(close[-\s]?up\s+(of\s+)?(a\s+)?(human\s+)?(face|faces|eyes|mouth|smiling\s+person|headshot)|model\s+holding|woman\s+carrying|person\s+wearing)\b/gi, 'isolated 3D studio product rotating cleanly without models or hands'],
    [/(?<!\bno\s)(?<!\bzero\s)(?<!\bavoid\s)\b(portrait|selfie|facial\s+expression|talking\s+head|human\s+face|human\s+faces|human\s+hands?|person|people|model)\b/gi, 'isolated standalone 3D product'],
    [/(?<!\bno\s)(?<!\bzero\s)(?<!\bavoid\s)\b(2D\s+frame|photo\s+collage|picture\s+card|infographic\s+overlay)\b/gi, 'borderless 3D studio turntable'],
    [/(?<!\bno\s)(?<!\bzero\s)(?<!\bavoid\s)\b(deformed\s+hands?|extra\s+fingers?|creepy)\b/gi, 'clean 3D product contour'],
    [/(?<!\bno\s)(?<!\bnever\s)\b(static\s+(product\s+)?(photo|image|slideshow|still)|slow\s+zoom[-\s]?in\s+with\s+subtle\s+parallax)\b/gi, 'smooth 360-degree 3D studio rotation with volumetric rim lights and macro detail zooms'],
  ];

  for (const [pattern, replacement] of blockedPatterns) {
    cleaned = cleaned.replace(pattern, replacement);
  }

  cleaned = cleaned.replace(/\s+/g, ' ').replace(/,\s*,/g, ',').trim();

  const themeDirection: Record<CommercialVisualTheme, string> = {
    minimalist_studio:
      'vibrant deep-purple and royal-violet 3D studio cyclorama with overhead volumetric spotlight beams, soft bokeh dust motes, and a glowing circular white-and-silver 3D podium with concentric purple neon floor rings',
    lifestyle_home:
      'rich royal-violet and amethyst 3D commercial stage lit by overhead dual spotlights, warm golden rim highlights, and a luminous circular 3D pedestal with clean soft depth shadow',
    tech_modern:
      'high-contrast electric-violet and ultra-purple 3D studio turntable with dramatic overhead volumetric spotlights, glowing white circular podium deck, neon lavender rings, and crisp specular rim light',
  };

  if (!cleaned) {
    const subject = sanitizeCommercialCopy(productTitle || 'the isolated hero product');
    cleaned = `Photorealistic 3D studio showcase of the isolated ${subject} hovering prominently over a glowing circular pedestal with rim highlights, subtle 3D tilt, and smooth camera push-in to craftsmanship details`;
  }

  const lower = cleaned.toLowerCase();
  const additions: string[] = [];

  if (!lower.includes('purple') && !lower.includes('violet') && !lower.includes('podium')) {
    additions.push(themeDirection[visualTheme]);
  }
  if (!lower.includes('zero 2d') && !lower.includes('zero people')) {
    additions.push(MANDATORY_STYLE_MODIFIERS);
  }

  return [cleaned.replace(/[.,;\s]+$/, ''), ...additions].join(', ');
}

/**
 * Builds the cohesive Google Veo Image-to-Video master commercial motion prompt
 * focusing 100% on the isolated product alone on a glowing circular podium in a vibrant purple studio.
 */
export function buildCombinedActionVideoPrompt(params: {
  product: {
    title: string;
    description?: string;
    features?: string[];
    category?: string;
  };
  scenes: CommercialScenePlan[];
  visualTheme: CommercialVisualTheme;
  aspectRatio: CommercialAspectRatio;
  durationSec?: number;
}): string {
  const cleanTitle = sanitizeCommercialCopy(params.product.title);
  const topFeatures = (params.product.features || [])
    .map((f) => sanitizeCommercialCopy(f))
    .filter(Boolean)
    .slice(0, 3)
    .join('; ');

  const themeLook: Record<CommercialVisualTheme, string> = {
    minimalist_studio:
      'vibrant deep-purple and violet 3D studio cyclorama with volumetric overhead spotlight beams, glowing white-and-silver circular 3D pedestal, concentric purple floor rings, and soft bokeh highlights',
    lifestyle_home:
      'rich amethyst-violet 3D commercial podium stage with dramatic overhead spotlights, warm rim accents, and soft reflective depth',
    tech_modern:
      'vivid royal-purple and neon-violet 3D studio pedestal with twin overhead spotlights, bright rim highlights, and luminous circular floor rings',
  };

  const leadSceneMotion = params.scenes
    .slice(0, 3)
    .map((s) => s.visualPrompt)
    .filter(Boolean)
    .join(' Then transition smoothly: ');

  return `Photorealistic 3D studio commercial film (${params.aspectRatio} vertical) showcasing ONLY the isolated "${cleanTitle}" cleanly extracted without any photo frames or clutter, hovering in 3D over a glowing circular studio podium. ${
    topFeatures ? `Highlight craft & features cleanly: ${topFeatures}. ` : ''
  }Environment: ${themeLook[params.visualTheme]}. ${
    leadSceneMotion
      ? `Motion choreography: ${leadSceneMotion}. `
      : 'Open immediately on a crisp 3D pedestal hero shot under purple overhead spotlights, sweep smoothly around product angles and close-up details, and finish centered above the glowing podium. '
  }Preserve exact product shape, colors, and proportions faithfully. ZERO people, ZERO human models or hands, ZERO 2D flat photo frames or cards, ZERO collages, ZERO source photo text overlays, ZERO captions, ZERO watermarks.`;
}

export function getVoiceStylePrompt(
  tone: CommercialVoiceTone,
  accent: CommercialVoiceAccent
): { voiceName: string; styleInstruction: string } {
  const regionNote = accent === 'uk' ? 'refined British' : 'natural North American';

  if (tone === 'energetic') {
    return {
      voiceName: 'Puck',
      styleInstruction: `Crisp, confident, upbeat ${regionNote} product showcase narration spoken at an unhurried 0.92x commercial pace with clear articulation and crisp natural pauses between sentences`,
    };
  }

  if (tone === 'calm_luxury') {
    return {
      voiceName: 'Charon',
      styleInstruction: `Calm, refined, smooth ${regionNote} commercial narration spoken at a measured 0.88x broadcast pace with unhurried phrasing and gentle pauses between sentences`,
    };
  }

  return {
    voiceName: 'Kore',
    styleInstruction: `Warm, clear, trustworthy ${regionNote} commercial narration spoken at a relaxed 0.90x studio pace with clean sentence pauses so every product benefit lands clearly`,
  };
}

/**
 * Formats DBuy branding and domain strictly for TTS audio pronunciation so AI voices
 * pronounce it clearly as "Dee Buy Store" / "dee buy store dot com" without dashes or garbled letters,
 * while keeping all visual on-screen copy and subtitles as "DBUY STORE" / "www.dbuystore.com".
 */
export function formatTextForTtsPronunciation(rawText: string): string {
  if (!rawText || typeof rawText !== 'string') return '';
  return rawText
    .replace(/\b(?:https?:\/\/)?(?:www\.)?d-?buy-?store\.com(?:\/[^\s.,!?;:)'"]*)?/gi, 'dee buy store dot com')
    .replace(/\bdbuy\.store\b/gi, 'dee buy dot store')
    .replace(/@d-?buy(?:\.store|store)\b/gi, 'at Dee Buy Store')
    .replace(/\b(?:d-?buy|dee-buy)\s+store\b/gi, 'Dee Buy Store')
    .replace(/\bd-?buystore\b/gi, 'Dee Buy Store')
    .replace(/\b(?:d-?buy|dee-buy)\b/gi, 'Dee Buy');
}

/**
 * Separates the spoken script cleanly from TTS metadata so meta-instructions,
 * accents, or style descriptions are NEVER embedded into the spoken text payload.
 */
export function buildEnglishTtsPrompt(
  script: string,
  tone: CommercialVoiceTone,
  accent: CommercialVoiceAccent
): { voiceName: string; styleInstruction: string; promptText: string; targetRate: number } {
  const preNormalized = formatTextForTtsPronunciation(script);
  const spokenOnly = sanitizeSpokenVoiceoverScript(preNormalized);
  const phoneticText = formatTextForTtsPronunciation(spokenOnly);
  const { voiceName, styleInstruction } = getVoiceStylePrompt(tone, accent);
  const targetRate = getSpeakingRateForTone(tone);
  return { voiceName, styleInstruction, promptText: phoneticText, targetRate };
}

/**
 * Ensures returned base64 audio bytes have a valid RIFF WAV header.
 */
export function ensureWavBase64(
  base64Audio: string,
  mimeType = 'audio/wav'
): { audioBase64: string; mimeType: string } {
  const cleanB64 = (base64Audio || '').includes(',')
    ? base64Audio.split(',')[1]
    : base64Audio;

  const binary = atob(cleanB64);
  const byteLen = binary.length;
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  if (
    byteLen >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46
  ) {
    return { audioBase64: cleanB64, mimeType: 'audio/wav' };
  }

  const lowerMime = (mimeType || '').toLowerCase();
  if (
    lowerMime.includes('mpeg') ||
    lowerMime.includes('mp3') ||
    lowerMime.includes('ogg') ||
    lowerMime.includes('webm') ||
    lowerMime.includes('mp4')
  ) {
    return { audioBase64: cleanB64, mimeType };
  }

  const rateMatch = lowerMime.match(/rate=(\d+)/);
  const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);

  const wavBytes = new Uint8Array(44 + byteLen);
  const view = new DataView(wavBytes.buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      wavBytes[offset + i] = str.charCodeAt(i);
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + byteLen, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, 'data');
  view.setUint32(40, byteLen, true);
  wavBytes.set(bytes, 44);

  let outBinary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < wavBytes.length; i += chunkSize) {
    outBinary += String.fromCharCode(...wavBytes.subarray(i, i + chunkSize));
  }

  return {
    audioBase64: btoa(outBinary),
    mimeType: 'audio/wav',
  };
}

/**
  * Generates a robust procedural 16kHz mono WAV voiceover track simulating speech rhythm and formants.
  */
export function generateFallbackSpeechWav(script: string): string {
  const sampleRate = 16000;
  const words = (script || 'Product showcase').split(/\s+/).filter(Boolean);
  const durationSec = Math.max(3, Math.min(15, words.length * 0.48));
  const numSamples = Math.round(sampleRate * durationSec);
  const buffer = new Int16Array(numSamples);

  let phase = 0;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const envelope = Math.sin((i / numSamples) * Math.PI);
    const syllableMod = Math.sin(t * words.length * 5.5 * Math.PI) > 0.05 ? 1.0 : 0.25;
    const carrier = Math.sin(phase) * 9000 * envelope * syllableMod;
    const formant = Math.sin(phase * 2.1) * 3500 * envelope * syllableMod;
    buffer[i] = Math.max(-32768, Math.min(32767, Math.round(carrier + formant)));
    phase += (2 * Math.PI * 215) / sampleRate;
  }

  const byteLen = buffer.byteLength;
  const wavBytes = new Uint8Array(44 + byteLen);
  const view = new DataView(wavBytes.buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let k = 0; k < str.length; k++) {
      wavBytes[offset + k] = str.charCodeAt(k);
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + byteLen, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, byteLen, true);
  wavBytes.set(new Uint8Array(buffer.buffer), 44);

  let outBinary = '';
  const chunkSize = 0x8000;
  for (let k = 0; k < wavBytes.length; k += chunkSize) {
    outBinary += String.fromCharCode(...wavBytes.subarray(k, k + chunkSize));
  }
  return btoa(outBinary);
}

/**
 * Generates clean, product-bound 4-scene kinetic callout & motion storyboard defaults
 * (Opening 3D Podium Hook -> Middle Angles & Features -> Closing CTA Bridge -> Final 3.0s Outro)
 * with dynamic durations calculated directly from calm commercial voiceover pacing.
 */
export function buildDirectorFallbackScenes(
  product: {
    title?: string;
    description?: string;
    features?: string[];
    price?: number;
  },
  visualTheme: CommercialVisualTheme = 'minimalist_studio',
  voiceTone: CommercialVoiceTone = 'friendly'
): CommercialScenePlan[] {
  const cleanTitle = sanitizeCommercialCopy(product.title || 'Featured Collection');
  const shortName = extractSpeakableProductName(cleanTitle);
  const cleanedFeatures = (product.features || [])
    .map((f) => sanitizeSpokenVoiceoverScript(String(f || '')))
    .filter(Boolean);

  const badge1 = (cleanedFeatures[0] || 'Fast Everyday Performance')
    .split(/\s+/)
    .slice(0, 4)
    .join(' ');
  const badge2 = (cleanedFeatures[1] || 'USB Charging & Compact')
    .split(/\s+/)
    .slice(0, 4)
    .join(' ');
  const badge3 = (cleanedFeatures[2] || 'Built For Real Results')
    .split(/\s+/)
    .slice(0, 4)
    .join(' ');

  const script = buildProductBoundInitialScript(product);
  const sentences = script
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const priceTag =
    Number(product.price) > 0
      ? `Only $${(Math.round(Number(product.price) * 100) / 100).toFixed(
          Number.isInteger(Number(product.price)) ? 0 : 2
        )}`
      : 'Limited Offer';

  const scenes: CommercialScenePlan[] = [
    {
      sceneNumber: 1,
      role: 'hook',
      roleLabel: 'Opening Hook · 3D Podium',
      durationSec: 2.8,
      headline: shortName.toUpperCase(),
      subheadline: `${badge1.toUpperCase()} // ${badge2.toUpperCase()}`,
      calloutBadge: badge1,
      specDetail: badge1,
      highlightWord: shortName.split(/\s+/)[0] || 'FEATURED',
      voiceoverLine: sentences[0] || `Meet ${shortName}.`,
      visualPrompt: optimizeCommercialVisualPrompt(
        `Immediate hero hook showcasing isolated ${cleanTitle} floating in 3D over a glowing silver circular podium in a vibrant purple studio with overhead spotlights`,
        visualTheme,
        cleanTitle
      ),
      negativePrompt: ENFORCED_NEGATIVE_PROMPT,
      motionStyle: 'tilt_3d',
      cameraMotion: 'tilt_3d',
    },
    {
      sceneNumber: 2,
      role: 'showcase',
      roleLabel: 'Angles & Core Features',
      durationSec: 3.0,
      headline: badge1.toUpperCase(),
      subheadline: badge2.toUpperCase(),
      calloutBadge: badge2,
      specDetail: badge2,
      highlightWord: badge1.split(/\s+/)[0] || 'POWER',
      voiceoverLine:
        sentences[1] || `Built for ${badge1.toLowerCase()}, with ${badge2.toLowerCase()} in seconds.`,
      visualPrompt: optimizeCommercialVisualPrompt(
        `Smooth 3D orbit revealing alternate angles, finish details, and key hardware of isolated ${cleanTitle} under bright purple studio spotlights`,
        visualTheme,
        cleanTitle
      ),
      negativePrompt: ENFORCED_NEGATIVE_PROMPT,
      motionStyle: 'light_sweep',
      cameraMotion: 'light_sweep',
    },
    {
      sceneNumber: 3,
      role: 'benefit',
      roleLabel: 'Real-World Value',
      durationSec: 2.8,
      headline: badge2.toUpperCase(),
      subheadline: badge3.toUpperCase(),
      calloutBadge: badge3,
      specDetail: badge3,
      highlightWord: badge2.split(/\s+/)[0] || 'SMART',
      voiceoverLine:
        sentences[2] && sentences[2] !== SUBSCRIBE_CTA_VOICEOVER
          ? sentences[2]
          : `Designed with ${badge3.toLowerCase()} for effortless everyday results.`,
      visualPrompt: optimizeCommercialVisualPrompt(
        `Dynamic macro close-up pushing into functional details and build quality of isolated ${cleanTitle} hovering above the glowing pedestal`,
        visualTheme,
        cleanTitle
      ),
      negativePrompt: ENFORCED_NEGATIVE_PROMPT,
      motionStyle: 'parallax_float',
      cameraMotion: 'parallax_float',
    },
    {
      sceneNumber: 4,
      role: 'cta',
      roleLabel: 'Offer & 3s Outro Handoff',
      durationSec: 3.0,
      headline: shortName.toUpperCase(),
      subheadline: `${priceTag.toUpperCase()} · DBUY STORE`,
      calloutBadge: priceTag,
      specDetail: 'www.dbuystore.com',
      highlightWord: 'DBUY',
      voiceoverLine: sentences[sentences.length - 1] || SUBSCRIBE_CTA_VOICEOVER,
      visualPrompt: optimizeCommercialVisualPrompt(
        `Final 3D hero reveal of isolated ${cleanTitle} above the spotlighted circular purple podium with warm golden rim highlights`,
        visualTheme,
        cleanTitle
      ),
      negativePrompt: ENFORCED_NEGATIVE_PROMPT,
      motionStyle: 'zoom_punch',
      cameraMotion: 'zoom_punch',
    },
  ];

  return allocateSceneDurationsFromVoiceover(scenes, script, { voiceTone });
}


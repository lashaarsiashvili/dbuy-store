import { GoogleGenAI, Type } from '@google/genai';
import {
  buildCombinedActionVideoPrompt,
  CommercialAspectRatio,
  CommercialMotionStyle,
  CommercialMusicMood,
  CommercialScenePlan,
  CommercialSceneRole,
  CommercialVideoPlan,
  CommercialVisualTheme,
  CommercialVoiceTone,
  countWords,
  ENFORCED_NEGATIVE_PROMPT,
  enforceShortVoiceoverScript,
  MANDATORY_STYLE_MODIFIERS,
  normalizeMotionStyle,
  optimizeCommercialVisualPrompt,
  sanitizeCommercialCopy,
  sanitizeSpokenVoiceoverScript,
  SUBSCRIBE_CTA_VOICEOVER,
} from '../../../src/utils/videoPromptOptimizer';

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

const ROLE_LABELS: Record<CommercialSceneRole, string> = {
  hook: 'Hook & Reveal',
  showcase: 'Key Benefit',
  benefit: 'Feature Proof',
  cta: 'Urgency CTA',
};

interface InlineImageInput {
  base64: string;
  mimeType: string;
}

async function generatePlanWithRetry(
  ai: GoogleGenAI,
  parts: Array<Record<string, any>>,
  schema: Record<string, any>
): Promise<{ response: any; modelUsed: string }> {
  const modelsToTry = [
    'gemini-2.5-pro',
    'gemini-2.5-flash',
    'gemini-3.1-flash-lite',
  ];
  let lastError: any = null;

  for (let attempt = 0; attempt < modelsToTry.length; attempt++) {
    const model = modelsToTry[attempt];
    try {
      const response = await ai.models.generateContent({
        model,
        contents: { parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema: schema,
        },
      });
      return { response, modelUsed: model };
    } catch (err: any) {
      lastError = err;
      const msg = String(err?.message || err || '');
      const isNotFound = msg.includes('404') || msg.includes('NOT_FOUND') || msg.includes('no longer available');
      const isTransient =
        isNotFound ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED');
      if (!isTransient || attempt === modelsToTry.length - 1) {
        throw err;
      }
      if (!isNotFound) {
        await new Promise((r) => setTimeout(r, 550 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

function sanitizeInlineImages(rawImages: unknown): InlineImageInput[] {
  if (!Array.isArray(rawImages)) return [];
  const results: InlineImageInput[] = [];
  for (const item of rawImages.slice(0, 4)) {
    if (!item || typeof item !== 'object') continue;
    const rawB64 = String((item as any).base64 || '').trim();
    const rawMime = String((item as any).mimeType || 'image/jpeg').trim();
    if (!rawB64) continue;
    const cleanB64 = rawB64.includes(',') ? rawB64.split(',')[1] : rawB64;
    if (cleanB64.length < 100 || cleanB64.length > 3_500_000) continue;
    const safeMime = /^image\/(jpeg|jpg|png|webp)$/i.test(rawMime)
      ? rawMime.toLowerCase().replace('image/jpg', 'image/jpeg')
      : 'image/jpeg';
    results.push({ base64: cleanB64, mimeType: safeMime });
  }
  return results;
}

export async function onRequestPost(context: any) {
  try {
    const env = context.env || {};
    const apiKey = env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'GEMINI_API_KEY is not configured on Cloudflare Pages secrets.',
        }),
        { status: 500, headers: CORS_HEADERS }
      );
    }

    const body = await context.request.json();
    const product = body?.product || {};
    const title = sanitizeCommercialCopy(String(product.title || '')).slice(0, 200);
    const description = sanitizeCommercialCopy(String(product.description || '')).slice(0, 1500);
    const features: string[] = Array.isArray(product.features)
      ? product.features
          .map((f: unknown) => sanitizeCommercialCopy(String(f || '')))
          .filter(Boolean)
          .slice(0, 10)
      : [];
    const category = sanitizeCommercialCopy(String(product.category || 'Featured Product')).slice(0, 80);
    const price = Number(product.price) > 0 ? `$${Number(product.price).toFixed(2)}` : '';

    if (!title) {
      return new Response(
        JSON.stringify({ success: false, error: 'Product title is required to plan a commercial video.' }),
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const visualTheme: CommercialVisualTheme =
      body?.visualTheme === 'lifestyle_home' || body?.visualTheme === 'tech_modern'
        ? body.visualTheme
        : 'minimalist_studio';

    const aspectRatio: CommercialAspectRatio =
      body?.aspectRatio === '16:9' ? '16:9' : '9:16';

    const voiceTone: CommercialVoiceTone =
      body?.voiceTone === 'calm_luxury' || body?.voiceTone === 'energetic'
        ? body.voiceTone
        : 'friendly';

    const musicMood: CommercialMusicMood =
      body?.musicMood === 'modern_corporate' ||
      body?.musicMood === 'chill_lofi' ||
      body?.musicMood === 'luxury_ambient'
        ? body.musicMood
        : 'upbeat_tech';

    const inlineImages = sanitizeInlineImages(body?.productImages);

    const ai = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const featuresText = features.length > 0 ? ` Key features: ${features.join('; ')}.` : '';
    const priceText = price ? ` Price: ${price}.` : '';
    const rawDescriptionInput = `${description || title}.${featuresText}${priceText}`.trim();

    const prompt = `# ROLE & OBJECTIVE
You are a high-converting TikTok, Instagram Reels & YouTube Shorts AI Commercial Director creating a punchy 12-second product ad for DBuy Store.
${
  inlineImages.length > 0
    ? `You are viewing ${inlineImages.length} real product photo(s) attached to this request. Study the exact product design, colors, finishes, standout features, and everyday use case.`
    : ''
}

# PART 1: PUNCHY 12-SECOND COMMERCIAL SCRIPT ("fullVoiceoverScript")
- Structure strictly as: Hook -> Key Benefit -> Proof/Demo -> Subscribe & Shop CTA.
- Target 26 to 42 words total (3 to 4 crisp, energetic sentences) tailored to a "${voiceTone}" voice delivery.
- Sound like a viral high-converting social brand ad — natural, vivid, scroll-stopping, and benefit-led.
- MUST end with this exact closing sentence synced to the final 3-second outro: "${SUBSCRIBE_CTA_VOICEOVER}"
- Distribute the spoken lines cleanly across the 4 scenes' "voiceoverLine" fields for narration voiceover (Scene 4 MUST deliver the subscribe call-to-action).

# PART 2: SCENE-BY-SCENE KINETIC TYPOGRAPHY & MOTION CHOREOGRAPHY ("scenes")
- Output exactly 4 scenes with roles: "hook", "showcase", "benefit", "cta" totaling ~9.6 seconds (followed by a 2s 3D Brand Intro & ~3s DBuy Social Outro).
- Scene cadence guidance for 9:16 3D studio rendering:
  * Scene 1 (hook): 360-degree 3D studio orbital reveal of the isolated product alone.
  * Scene 2 (showcase): Smooth macro zoom highlighting surface/material texture (e.g. vegan leather grain, weave, brushed finish).
  * Scene 3 (benefit): Smooth 3D close-up showcasing hardware, metallic clasp/zipper, and interior capacity or craftsmanship.
  * Scene 4 (cta): Clean closing 360-degree hero orbit synced with subscribe CTA.
- For EACH scene, craft:
  * "calloutBadge": A punchy 2-4 word feature pill badge tailored strictly to this exact product (e.g. "Vegan Leather Finish", "Gold Hardware Clasp", "Spacious Interior", "360° Crafted Form").
  * "headline": Ultra-crisp kinetic display title (2-4 words, punchy).
  * "subheadline": Short supporting benefit (3-6 words).
  * "highlightWord": Single bold power word from that scene to pop in accent color.
  * "motionStyle": Choose the best dynamic 60fps camera/motion transition from ONLY these 4 values (vary across scenes):
    - "zoom_punch" (Fast Zoom-Punch with spring snap & impact ring)
    - "whip_pan" (Whip-Pan Snap directional slide)
    - "tilt_3d" (3D Perspective Orbital Tilt showcase)
    - "light_sweep" (Studio Light Sweep volumetric sheen across texture)
  * "voiceoverLine": The exact spoken narration phrase for this beat.
  * "visualPrompt": Pure 3D visual direction focusing 100% on the isolated product alone rotating/floating in a clean 3D studio environment (ZERO people, ZERO human models/hands, ZERO 2D flat picture frames, ZERO infographic text).

# PART 3: CINEMATIC IMAGE-TO-VIDEO PROMPT ("veoPrompt"), IMAGE AUDIT ("imageAudit") & MUSIC MOOD ("recommendedMusicMood")
- "veoPrompt": Write a vivid, cinematic Image-to-Video prompt for Google Veo (${aspectRatio} vertical commercial) animating ONLY the isolated hero product floating and rotating 360 degrees in a sleek modern 3D studio environment, with smooth macro zooms into surface texture, metal hardware, zippers, and interior craft — strictly ZERO people, ZERO models/hands, ZERO 2D picture frames or collage cards, ZERO infographic text overlays, and ZERO watermarks.
- "imageAudit": Audit EVERY attached product image index (0..N-1) so clean product-only shots are prioritized and cluttered/person photos are cropped or excluded:
  * "index": zero-based image index
  * "hasPersonOrModel": true if any person, model, face, or human hand appears anywhere in the image
  * "hasInfographicTextOrCollage": true if the image contains supplier infographic text overlays, arrows, collage grids, or decorative banners
  * "cleanScore": 0-100 quality score (90+ for clean isolated product alone on plain backdrop; <40 if person/model or heavy text clutter)
  * "subjectBox": [ymin, xmin, ymax, xmax] normalized 0-1000 tight bounding box enclosing ONLY the standalone product silhouette (excluding models, text labels, or collage frames)
  * "focusPart": one of ["hero_360", "texture", "hardware_zipper", "interior_capacity", "clutter"]
- "recommendedMusicMood": Choose the single best matching background music mood from ONLY ["upbeat_tech", "modern_corporate", "chill_lofi", "luxury_ambient"].

# PART 4: ACCENT COLOR ("accentColorHex")
- Pick one clean vibrant hex color (e.g., "#0D92FF", "#38BDF8", "#F97316", "#10B981", "#A855F7") that harmonizes with the product photos for ambient glow and kinetic badges.

# STRICT NEGATIVE CONSTRAINTS
- NEVER include meta-instructions, prompt labels, voice/accent names, SKUs, dimensions, or shipping boilerplate inside "fullVoiceoverScript", "calloutBadge", or scene descriptions.
- NEVER include people, models, hands, 2D picture frames, white cards, collage layouts, or embedded infographic text/logos in "veoPrompt" or scene visual prompts.
- NEVER output words like "voiceover", "American English", "British English", "commercial", or "studio lighting" inside spoken copy.

# PRODUCT INPUT DATA
Product Title: ${title}
Category: ${category}
Visual Theme: ${visualTheme} (${aspectRatio})
Product Details: ${rawDescriptionInput}`;

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        accentColorHex: {
          type: Type.STRING,
          description: 'Vibrant hex accent color matching the product palette (e.g. #0D92FF).',
        },
        recommendedMusicMood: {
          type: Type.STRING,
          description: 'One of: upbeat_tech, modern_corporate, chill_lofi, luxury_ambient',
        },
        veoPrompt: {
          type: Type.STRING,
          description: 'Cinematic 3D studio Google Veo Image-to-Video prompt with 360-degree rotation of the isolated product alone, macro texture/hardware zoom, zero people, zero 2D frames, and zero text.',
        },
        fullVoiceoverScript: {
          type: Type.STRING,
          description:
            'Punchy 12-15 second (26-44 word) Hook -> Key Benefit -> Subscribe CTA commercial script ending with "Subscribe to our channel for more amazing deals and shop now at www.dbuystore.com!".',
        },
        imageAudit: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              index: { type: Type.INTEGER },
              hasPersonOrModel: { type: Type.BOOLEAN },
              hasInfographicTextOrCollage: { type: Type.BOOLEAN },
              cleanScore: { type: Type.INTEGER },
              subjectBox: {
                type: Type.ARRAY,
                items: { type: Type.INTEGER },
              },
              focusPart: { type: Type.STRING },
            },
            required: ['index', 'hasPersonOrModel', 'hasInfographicTextOrCollage', 'cleanScore'],
          },
        },
        scenes: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              sceneNumber: { type: Type.INTEGER },
              role: { type: Type.STRING },
              durationSec: { type: Type.NUMBER },
              calloutBadge: {
                type: Type.STRING,
                description: 'Punchy 2-4 word kinetic callout badge tailored to this product.',
              },
              headline: { type: Type.STRING },
              subheadline: { type: Type.STRING },
              highlightWord: { type: Type.STRING },
              voiceoverLine: { type: Type.STRING },
              visualPrompt: { type: Type.STRING },
              motionStyle: {
                type: Type.STRING,
                description: 'One of: zoom_punch, whip_pan, tilt_3d, light_sweep',
              },
            },
            required: [
              'sceneNumber',
              'role',
              'durationSec',
              'calloutBadge',
              'headline',
              'subheadline',
              'highlightWord',
              'voiceoverLine',
              'visualPrompt',
              'motionStyle',
            ],
          },
        },
      },
      required: ['accentColorHex', 'recommendedMusicMood', 'veoPrompt', 'fullVoiceoverScript', 'scenes'],
    };

    const parts: Array<Record<string, any>> = [
      ...inlineImages.map((img) => ({
        inlineData: {
          mimeType: img.mimeType,
          data: img.base64,
        },
      })),
      { text: prompt },
    ];

    const { response, modelUsed } = await generatePlanWithRetry(ai, parts, responseSchema);
    const rawText = (response?.text || '').trim();
    if (!rawText) {
      return new Response(
        JSON.stringify({ success: false, error: 'Gemini Director returned an empty commercial plan.' }),
        { status: 502, headers: CORS_HEADERS }
      );
    }

    const parsed = JSON.parse(rawText);
    const rawScenes = Array.isArray(parsed?.scenes) ? parsed.scenes : [];
    const expectedRoles: CommercialSceneRole[] = ['hook', 'showcase', 'benefit', 'cta'];
    const defaultDurations = [2.3, 2.5, 2.5, 2.3];

    const fullVoiceoverScript = enforceShortVoiceoverScript(
      String(parsed?.fullVoiceoverScript || ''),
      { title, description, features }
    );

    const scriptSentences = fullVoiceoverScript
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const normalizedScenes: CommercialScenePlan[] = expectedRoles.map((expectedRole, idx) => {
      const src = rawScenes[idx] || {};
      const durationSec = defaultDurations[idx] || 2.4;
      const motionStyle: CommercialMotionStyle = normalizeMotionStyle(
        String(src.motionStyle || src.cameraMotion || ''),
        idx
      );

      const fallbackLine =
        idx === 3
          ? SUBSCRIBE_CTA_VOICEOVER
          : scriptSentences[idx] || '';
      const syncedLine =
        idx === 3
          ? SUBSCRIBE_CTA_VOICEOVER
          : sanitizeSpokenVoiceoverScript(String(src.voiceoverLine || '')).slice(0, 200) || fallbackLine;
      const headline =
        sanitizeCommercialCopy(String(src.headline || '')).slice(0, 44) ||
        ROLE_LABELS[expectedRole];
      const calloutBadge =
        sanitizeCommercialCopy(String(src.calloutBadge || '')).slice(0, 34) || headline;
      const highlightWord =
        sanitizeCommercialCopy(String(src.highlightWord || '')).split(/\s+/)[0]?.slice(0, 20) ||
        headline.split(/\s+/)[0] ||
        'DBUY';

      return {
        sceneNumber: idx + 1,
        role: expectedRole,
        roleLabel: ROLE_LABELS[expectedRole],
        durationSec,
        calloutBadge,
        headline,
        subheadline: sanitizeCommercialCopy(String(src.subheadline || '')).slice(0, 72),
        highlightWord,
        voiceoverLine: syncedLine,
        visualPrompt: optimizeCommercialVisualPrompt(
          String(src.visualPrompt || ''),
          visualTheme,
          title
        ),
        negativePrompt: ENFORCED_NEGATIVE_PROMPT,
        motionStyle,
        cameraMotion: motionStyle,
      };
    });

    const estimatedDurationSec =
      Math.round(normalizedScenes.reduce((sum, s) => sum + s.durationSec, 0) * 10) / 10;
    const rawHex = String(parsed?.accentColorHex || '').trim();
    const accentColorHex = /^#[0-9a-fA-F]{6}$/.test(rawHex) ? rawHex : '#0D92FF';

    const rawMood = String(parsed?.recommendedMusicMood || '').trim();
    const recommendedMusicMood: CommercialMusicMood =
      rawMood === 'modern_corporate' ||
      rawMood === 'chill_lofi' ||
      rawMood === 'luxury_ambient' ||
      rawMood === 'upbeat_tech'
        ? rawMood
        : musicMood;

    const rawVeoPrompt = sanitizeCommercialCopy(String(parsed?.veoPrompt || '')).slice(0, 1200);
    const combinedActionPrompt =
      rawVeoPrompt.length > 35
        ? optimizeCommercialVisualPrompt(rawVeoPrompt, visualTheme, title)
        : buildCombinedActionVideoPrompt({
            product: { title, description, features, category },
            scenes: normalizedScenes,
            visualTheme,
            aspectRatio,
            durationSec: estimatedDurationSec,
          });

    const rawAudit = Array.isArray(parsed?.imageAudit) ? parsed.imageAudit : [];
    const imageAudit = rawAudit
      .map((item: any) => ({
        index: Number(item?.index ?? 0),
        hasPersonOrModel: Boolean(item?.hasPersonOrModel),
        hasInfographicTextOrCollage: Boolean(item?.hasInfographicTextOrCollage),
        cleanScore: clamp(Number(item?.cleanScore ?? 75), 0, 100),
        subjectBox:
          Array.isArray(item?.subjectBox) && item.subjectBox.length === 4
            ? (item.subjectBox.map((n: any) => clamp(Number(n) || 0, 0, 1000)) as [
                number,
                number,
                number,
                number,
              ])
            : undefined,
        focusPart: typeof item?.focusPart === 'string' ? item.focusPart : undefined,
      }))
      .filter((item: any) => Number.isFinite(item.index) && item.index >= 0);

    const plan: CommercialVideoPlan = {
      scenes: normalizedScenes,
      fullVoiceoverScript,
      combinedActionPrompt,
      wordCount: countWords(fullVoiceoverScript),
      estimatedDurationSec,
      visualTheme,
      aspectRatio,
      voiceTone,
      musicMood: recommendedMusicMood,
      recommendedMusicMood,
      mandatoryStyleModifiers: MANDATORY_STYLE_MODIFIERS,
      negativePrompt: ENFORCED_NEGATIVE_PROMPT,
      modelUsed,
      accentColorHex,
      ...(imageAudit.length > 0 ? { imageAudit } : {}),
    };

    return new Response(
      JSON.stringify({
        success: true,
        plan,
        modelUsed,
        analyzedImagesCount: inlineImages.length,
      }),
      {
        status: 200,
        headers: CORS_HEADERS,
      }
    );
  } catch (err: any) {
    console.error('[CF-VIDEO-AD-PLAN] Error:', err);
    return new Response(
      JSON.stringify({
        success: false,
        error: err?.message || 'Failed to generate commercial video script plan.',
      }),
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

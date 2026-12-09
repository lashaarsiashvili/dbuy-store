import { GoogleGenAI, Type } from '@google/genai';
import {
  allocateSceneDurationsFromVoiceover,
  CommercialScenePlan,
  enforceShortVoiceoverScript,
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

function computeDiscountTag(priceStr: string, origPriceStr: string): string {
  const p = parseFloat(priceStr.replace(/[^0-9.]/g, ''));
  const op = parseFloat(origPriceStr.replace(/[^0-9.]/g, ''));
  if (op > p && p > 0) {
    const pct = Math.round(((op - p) / op) * 100);
    if (pct > 0) return `-${pct}% OFF`;
  }
  return 'SPECIAL OFFER';
}

function buildFallbackYouTubePlan(
  title: string,
  price: string,
  origPrice: string,
  features: string[],
  _aspectRatio: string,
  productId?: string
) {
  const f1 = features[0] || 'Aerospace Aluminum & Precision Finish';
  const f2 = features[1] || 'Engineered for Everyday Peak Performance';
  const f3 = features[2] || 'Uncompromising Build & Long-Term Reliability';
  const priceDisplay = price ? `$${price}` : 'Special Price';
  const discountTag = computeDiscountTag(price, origPrice);
  const productUrl = productId ? `https://www.dbuystore.com/product/${productId}` : 'https://www.dbuystore.com';
  const youtubeDescription = [
    `The ultimate ${title.slice(0, 45)} is finally here! 🔥`,
    '👉 Get yours here:',
    productUrl,
    `⚡ Only ${priceDisplay} (${discountTag}) • ${f1.slice(0, 32)}`,
    '#tech #gadgets #dbuystore #shorts #shopping',
  ].join('\n');

  const rawFallbackScenes: CommercialScenePlan[] = [
    {
      sceneNumber: 1,
      role: 'hook',
      roleLabel: 'Opening Hook · 3D Podium',
      durationSec: 3.4,
      headline: title.slice(0, 32).toUpperCase(),
      subheadline: f1.slice(0, 44).toUpperCase(),
      calloutBadge: 'NEW ARRIVAL',
      specDetail: f1.slice(0, 40),
      voiceover: `Upgrade your routine with ${title.slice(0, 35)}.`,
      voiceoverLine: `Upgrade your routine with ${title.slice(0, 35)}.`,
      visualPrompt: 'Purple studio 3D podium showcase',
      negativePrompt: '',
      cameraMotion: 'tilt_3d',
      cameraChoreography: 'tilt_3d',
    },
    {
      sceneNumber: 2,
      role: 'showcase',
      roleLabel: 'Angles & Core Features',
      durationSec: 3.8,
      headline: f1.slice(0, 32).toUpperCase(),
      subheadline: f2.slice(0, 44).toUpperCase(),
      calloutBadge: (features[0] || 'PRO BUILD').slice(0, 24).toUpperCase(),
      specDetail: f1.slice(0, 40),
      voiceover: `Built with ${f1.slice(0, 42)} for effortless daily results.`,
      voiceoverLine: `Built with ${f1.slice(0, 42)} for effortless daily results.`,
      visualPrompt: 'Purple studio 3D podium angles',
      negativePrompt: '',
      cameraMotion: 'light_sweep',
      cameraChoreography: 'light_sweep',
    },
    {
      sceneNumber: 3,
      role: 'benefit',
      roleLabel: 'Real-World Value',
      durationSec: 3.6,
      headline: f2.slice(0, 32).toUpperCase(),
      subheadline: f3.slice(0, 44).toUpperCase(),
      calloutBadge: '5-STAR RATED',
      specDetail: '4.9 ★ Verified Customer Rating',
      voiceover: `Featuring ${f2.slice(0, 42)} whenever you need it.`,
      voiceoverLine: `Featuring ${f2.slice(0, 42)} whenever you need it.`,
      visualPrompt: 'Purple studio macro craft view',
      negativePrompt: '',
      cameraMotion: 'parallax_float',
      cameraChoreography: 'parallax_float',
    },
    {
      sceneNumber: 4,
      role: 'cta',
      roleLabel: 'Offer & 3s Outro Handoff',
      durationSec: 4.0,
      headline: 'ORDER YOURS TODAY',
      subheadline: `Now ${priceDisplay} at DBUY STORE`,
      calloutBadge: discountTag,
      specDetail: 'www.dbuystore.com',
      voiceover: SUBSCRIBE_CTA_VOICEOVER,
      voiceoverLine: SUBSCRIBE_CTA_VOICEOVER,
      visualPrompt: 'Purple studio closing hero orbit',
      negativePrompt: '',
      cameraMotion: 'zoom_punch',
      cameraChoreography: 'zoom_punch',
    },
  ];
  const fullScript = `Upgrade your routine with ${title.slice(0, 35)}. Built with ${f1.slice(0, 40)} for effortless daily results. ${SUBSCRIBE_CTA_VOICEOVER}`;
  const scenes = allocateSceneDurationsFromVoiceover(rawFallbackScenes, fullScript, {
    voiceTone: 'friendly',
  });
  const estimatedDurationSec = Math.round(scenes.reduce((sum, s) => sum + s.durationSec, 0) * 10) / 10;

  return {
    dominantColors: {
      primaryAccent: '#A78BFA',
      secondaryGlow: '#C4B5FD',
      pedestalColor: '#2E1065',
    },
    visualHook: 'PURPLE SPOTLIGHT 3D SHOWCASE',
    discountTag,
    ratingScore: 4.9,
    ratingReviewCount: 1280,
    youtubeTitle: `${title.slice(0, 45)} — Official Showcase ⚡ #Shorts #DBUY`,
    youtubeDescription,
    youtubeTags: ['dbuy', 'dbuystore', 'tech', 'gadgets', 'shorts', 'review', 'shopping'],
    ctaText: 'Shop Now at www.dbuystore.com',
    fullVoiceoverScript: fullScript,
    scenes,
    estimatedDurationSec,
    modelUsed: 'deterministic-fallback',
  };
}

export async function onRequestPost(context: any) {
  try {
    const req = context.request;
    const env = context.env || {};
    const body = await req.json().catch(() => ({}));
    const product = body.product || {};
    const productId = String(product.id || '').trim();
    const title = String(product.title || '').trim().slice(0, 250);
    const price = String(product.price ?? '').trim();
    const origPrice = String(product.origPrice ?? '').trim();
    const features: string[] = Array.isArray(product.features)
      ? product.features.map((f: unknown) => String(f || '').trim()).filter(Boolean).slice(0, 8)
      : [];
    const images: string[] = Array.isArray(product.images)
      ? product.images.map((img: unknown) => String(img || '').trim()).filter(Boolean).slice(0, 6)
      : [];
    const imageParts: Array<{ mimeType: string; data: string }> = Array.isArray(product.imageParts)
      ? product.imageParts
      : Array.isArray(body.imageParts)
      ? body.imageParts
      : [];
    const aspectRatio = body.aspectRatio === '16:9' ? '16:9' : '9:16';

    if (!title) {
      return new Response(
        JSON.stringify({ success: false, error: 'Product title is required' }),
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const apiKey = env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY;
    if (!apiKey) {
      const fallbackPlan = buildFallbackYouTubePlan(title, price, origPrice, features, aspectRatio, productId);
      return new Response(
        JSON.stringify({ success: true, plan: fallbackPlan, modelUsed: 'deterministic-fallback' }),
        { status: 200, headers: CORS_HEADERS }
      );
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const directProductUrl = productId
      ? `https://www.dbuystore.com/product/${productId}`
      : 'https://www.dbuystore.com';

    const promptText = `You are an elite 3D motion-graphics commercial director creating a vibrant Purple Studio promotional ad for YouTube (${aspectRatio === '9:16' ? 'YouTube Shorts (9:16 vertical)' : 'Standard YouTube (16:9 widescreen)'}).

Visually examine ONLY the isolated product's design, materials, hardware, and silhouette from the provided image(s), strictly ignoring and stripping any source text overlays, watermarks, people, models, hands, or flat template cards:
- Title: ${title}
- Price: $${price}${origPrice ? ` (Original: $${origPrice})` : ''}
- Key Specs & Features: ${features.join('; ') || 'Premium craftsmanship, refined materials, everyday durability'}
- Product Image URLs: ${images.join(', ') || 'Official product photos'}

Analyze the product and return a structured JSON commercial plan:
1. dominantColors:
   - primaryAccent: Luminous studio highlight hex code pairing with the vibrant purple stage (e.g. #A78BFA, #FACC15, #7C3AED, #38BDF8).
   - secondaryGlow: Complementary neon violet glow hex code (#C4B5FD).
   - pedestalColor: Deep purple/silver pedestal shadow accent (#2E1065).
2. visualHook: 2 to 4 punchy words tailored specifically to this product category.
3. discountTag: Formatted discount tag like "-28% OFF" or "SPECIAL LAUNCH PRICE".
4. ratingScore: Realistic rating score like 4.9.
5. ratingReviewCount: Realistic review count like 1420.
6. scenes: Exactly 4 choreographed 3D showcase scenes opening immediately on the purple spotlight circular podium (zero pre-roll intro) and synced cleanly ahead of the final 3.0-second www.dbuystore.com Subscribe outro:
   - Scene 1 (Opening Hook / 3D Podium): Immediate floating 3D product reveal on a glowing silver circular pedestal under volumetric purple spotlights.
   - Scene 2 (Angles & Core Features): Smooth 3D angle reveal highlighting standout specs, charging/power, and surface craft.
   - Scene 3 (Real-World Value): Macro 3D close-up demonstrating fast performance and practical everyday benefit.
   - Scene 4 (Offer & 3s Outro Handoff): Closing hero orbit, deal price reveal, and smooth handoff to the 3.0s DBUY STORE Subscribe outro.
   For each scene:
   - sceneNumber: 1, 2, 3, or 4
   - role: "hook", "showcase", "benefit", or "cta"
   - roleLabel: Short label
   - durationSec: calm pacing duration between 2.8 and 5.2 seconds matching its sentence word count
   - headline: 2 to 4 punchy uppercase words
   - subheadline: 3 to 7 words describing the key benefit
   - calloutBadge: Concise spec badge tailored strictly to this product
   - specDetail: Concise product craft/power detail
   - voiceover: 1 calm, natural spoken English sentence designed for ~0.90x pacing (Scene 4 MUST be "${SUBSCRIBE_CTA_VOICEOVER}")
   - cameraChoreography: one of ["tilt_3d", "parallax_float", "light_sweep", "dof_blur_whip", "zoom_punch"]
7. fullVoiceoverScript: A calm, unhurried 28–40 word English commercial script combining the 4 sentences and closing with "${SUBSCRIBE_CTA_VOICEOVER}".
8. youtubeTitle: Catchy YouTube title (under 70 chars) with hashtags.
9. youtubeDescription: Strictly 5 clean lines for YouTube's clickable hyperlink parser:
   Line 1: Attention-grabbing 1-sentence YouTuber hook + emoji.
   Line 2: "👉 Get yours here:"
   Line 3: "${directProductUrl}" (isolated on its own empty line with NO trailing punctuation)
   Line 4: "⚡ Only $${price} (${computeDiscountTag(price, origPrice)}) • ${features[0] ? features[0].slice(0, 30) : 'Premium Craft'}"
   Line 5: 3-5 relevant hashtags including #dbuystore #shorts
10. youtubeTags: Array of 6-8 relevant tags.
11. ctaText: Call-to-action button label ("Subscribe & Shop at www.dbuystore.com").`;

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        dominantColors: {
          type: Type.OBJECT,
          properties: {
            primaryAccent: { type: Type.STRING },
            secondaryGlow: { type: Type.STRING },
            pedestalColor: { type: Type.STRING },
          },
          required: ['primaryAccent', 'secondaryGlow', 'pedestalColor'],
        },
        visualHook: { type: Type.STRING },
        discountTag: { type: Type.STRING },
        ratingScore: { type: Type.NUMBER },
        ratingReviewCount: { type: Type.INTEGER },
        youtubeTitle: { type: Type.STRING },
        youtubeDescription: { type: Type.STRING },
        youtubeTags: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
        ctaText: { type: Type.STRING },
        fullVoiceoverScript: { type: Type.STRING },
        scenes: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              sceneNumber: { type: Type.INTEGER },
              role: { type: Type.STRING },
              roleLabel: { type: Type.STRING },
              headline: { type: Type.STRING },
              subheadline: { type: Type.STRING },
              calloutBadge: { type: Type.STRING },
              specDetail: { type: Type.STRING },
              voiceover: { type: Type.STRING },
              cameraChoreography: { type: Type.STRING },
              durationSec: { type: Type.NUMBER },
            },
            required: [
              'sceneNumber',
              'role',
              'headline',
              'subheadline',
              'calloutBadge',
              'voiceover',
              'cameraChoreography',
              'durationSec',
            ],
          },
        },
      },
      required: [
        'dominantColors',
        'visualHook',
        'scenes',
        'fullVoiceoverScript',
        'youtubeTitle',
        'youtubeDescription',
        'ctaText',
      ],
    };

    // Prepare multimodal contents if images are passed
    const geminiContents: any[] = [];
    if (Array.isArray(imageParts) && imageParts.length > 0) {
      for (const p of imageParts.slice(0, 3)) {
        if (p?.data && p?.mimeType) {
          geminiContents.push({
            inlineData: {
              mimeType: p.mimeType,
              data: p.data,
            },
          });
        }
      }
    }
    geminiContents.push({ text: promptText });

    let geminiResponse: any = null;
    let modelUsed = 'gemini-2.5-pro';

    try {
      // 1. Try gemini-2.5-pro first
      geminiResponse = await ai.models.generateContent({
        model: 'gemini-2.5-pro',
        contents: { parts: geminiContents },
        config: {
          responseMimeType: 'application/json',
          responseSchema,
        },
      });
    } catch (proErr: any) {
      console.warn(
        '[YOUTUBE-STUDIO-CF] gemini-2.5-pro failed or rate-limited, falling back to gemini-2.5-flash:',
        proErr?.message || proErr
      );
      modelUsed = 'gemini-2.5-flash';
      // 2. Fallback to gemini-2.5-flash
      try {
        geminiResponse = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: { parts: geminiContents },
          config: {
            responseMimeType: 'application/json',
            responseSchema,
          },
        });
      } catch (flashErr: any) {
        console.warn(
          '[YOUTUBE-STUDIO-CF] gemini-2.5-flash failed, using fallback:',
          flashErr?.message || flashErr
        );
        const fallbackPlan = buildFallbackYouTubePlan(title, price, origPrice, features, aspectRatio, productId);
        return new Response(
          JSON.stringify({ success: true, plan: fallbackPlan, modelUsed: 'deterministic-fallback' }),
          { status: 200, headers: CORS_HEADERS }
        );
      }
    }

    const rawText = (geminiResponse?.text || '').trim();
    if (!rawText) {
      const fallbackPlan = buildFallbackYouTubePlan(title, price, origPrice, features, aspectRatio, productId);
      return new Response(
        JSON.stringify({ success: true, plan: fallbackPlan, modelUsed: 'deterministic-fallback' }),
        { status: 200, headers: CORS_HEADERS }
      );
    }

    let parsed: any;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      const fallbackPlan = buildFallbackYouTubePlan(title, price, origPrice, features, aspectRatio, productId);
      return new Response(
        JSON.stringify({ success: true, plan: fallbackPlan, modelUsed: 'deterministic-fallback' }),
        { status: 200, headers: CORS_HEADERS }
      );
    }

    const rawScenes = Array.isArray(parsed?.scenes) ? parsed.scenes : [];
    const roleMap: Record<number, { role: string; roleLabel: string; camera: string; badge: string }> = {
      0: { role: 'hook', roleLabel: 'The Hook', camera: 'tilt_3d', badge: 'NEW ARRIVAL' },
      1: { role: 'showcase', roleLabel: 'Feature & Craft', camera: 'light_sweep', badge: 'PRO BUILD' },
      2: { role: 'benefit', roleLabel: 'Everyday Benefit', camera: 'parallax_float', badge: '5-STAR RATED' },
      3: { role: 'cta', roleLabel: 'Special Offer', camera: 'zoom_punch', badge: 'LIMITED DEAL' },
    };

    const validCameras = ['tilt_3d', 'parallax_float', 'light_sweep', 'dof_blur_whip', 'zoom_punch'];

    const discountTag = String(parsed.discountTag || computeDiscountTag(price, origPrice)).slice(0, 24);
    const fullVoiceoverScript = enforceShortVoiceoverScript(
      String(parsed.fullVoiceoverScript || ''),
      { title, features }
    );

    const rawSceneList: CommercialScenePlan[] = [0, 1, 2, 3].map((idx) => {
      const src = rawScenes[idx] || {};
      const def = roleMap[idx];
      const validCam = validCameras.includes(src.cameraChoreography || src.cameraMotion)
        ? (src.cameraChoreography || src.cameraMotion)
        : def.camera;
      const voLine = idx === 3 ? SUBSCRIBE_CTA_VOICEOVER : String(src.voiceover || '').slice(0, 200);

      return {
        sceneNumber: idx + 1,
        role: def.role as CommercialScenePlan['role'],
        roleLabel: String(src.roleLabel || def.roleLabel).slice(0, 30),
        durationSec: Math.max(2.6, Math.min(6.5, Number(src.durationSec) || 3.4)),
        headline: String(src.headline || def.roleLabel).toUpperCase().slice(0, 48),
        subheadline: String(src.subheadline || title).slice(0, 80),
        calloutBadge: String(src.calloutBadge || def.badge).toUpperCase().slice(0, 28),
        specDetail: String(src.specDetail || features[idx] || '').slice(0, 60),
        voiceover: voLine,
        voiceoverLine: voLine,
        visualPrompt: '',
        negativePrompt: '',
        cameraChoreography: validCam,
        cameraMotion: validCam as CommercialScenePlan['cameraMotion'],
      };
    });

    const allocatedScenes = allocateSceneDurationsFromVoiceover(
      rawSceneList,
      fullVoiceoverScript,
      { voiceTone: 'friendly' }
    );

    let timeAccum = 0;
    const scenes = allocatedScenes.map((s) => {
      const sceneStart = Math.round(timeAccum * 10) / 10;
      timeAccum += s.durationSec;
      const sceneEnd = Math.round(timeAccum * 10) / 10;
      return {
        ...s,
        timestampStart: sceneStart,
        timestampEnd: sceneEnd,
      };
    });

    const totalDurationSec = Math.round(timeAccum * 10) / 10;

    const plan = {
      dominantColors: {
        primaryAccent: String(parsed.dominantColors?.primaryAccent || '#A78BFA'),
        secondaryGlow: String(parsed.dominantColors?.secondaryGlow || '#C4B5FD'),
        pedestalColor: String(parsed.dominantColors?.pedestalColor || '#2E1065'),
      },
      visualHook: String(parsed.visualHook || 'PRECISION CRAFT & PERFORMANCE').slice(0, 50),
      discountTag,
      ratingScore: Number(parsed.ratingScore) || 4.9,
      ratingReviewCount: Number(parsed.ratingReviewCount) || 1280,
      scenes,
      fullVoiceoverScript,
      youtubeTitle: String(
        parsed.youtubeTitle || `${title.slice(0, 40)} — Official Showcase ⚡ #Shorts #DBUY`
      ).trim().slice(0, 100),
      youtubeDescription: (() => {
        const raw = String(parsed.youtubeDescription || '').trim();
        // If Gemini followed the instructions and has the standalone URL, keep it, otherwise format cleanly
        if (raw && raw.includes(directProductUrl) && raw.split('\n').length <= 7) {
          return raw;
        }
        const hook = `The ultimate ${title.slice(0, 42)} is finally here! 🔥`;
        const f1 = (features[0] || 'Premium Engineering').slice(0, 32);
        const f2 = (features[1] || 'Studio-Grade Finish').slice(0, 32);
        return [
          hook,
          '👉 Get yours here:',
          directProductUrl,
          `⚡ Only $${price || 'Special Price'} (${discountTag}) • ${f1} • ${f2}`,
          '#tech #gadgets #dbuystore #shorts #trending',
        ].join('\n');
      })(),
      youtubeTags: Array.isArray(parsed.youtubeTags)
        ? parsed.youtubeTags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 10)
        : ['tech', 'dbuy', 'shorts', 'shopping'],
      ctaText: String(parsed.ctaText || 'Shop Now at DBUYStore.com').trim().slice(0, 40),
      estimatedDurationSec: totalDurationSec,
      modelUsed,
    };

    return new Response(JSON.stringify({ success: true, plan, modelUsed }), {
      status: 200,
      headers: CORS_HEADERS,
    });
  } catch (err: any) {
    console.error('[YOUTUBE-STUDIO-CF] Unhandled error:', err);
    return new Response(
      JSON.stringify({ success: false, error: err?.message || 'Failed to generate YouTube video plan' }),
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

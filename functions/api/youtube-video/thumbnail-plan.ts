import { GoogleGenAI, Type } from '@google/genai';

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestPost(context: any) {
  try {
    const req = context.request;
    const env = context.env || {};
    const body = await req.json().catch(() => ({}));
    const product = body.product || {};
    const title = String(product.title || 'Product').trim().slice(0, 200);
    const price = String(product.price ?? '159').trim();
    const origPrice = String(product.origPrice ?? '250').trim();

    const apiKey = env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY;
    if (!apiKey) {
      return new Response(
        JSON.stringify({
          success: true,
          headline: 'GAME CHANGER!',
          subheadline: title.slice(0, 35),
          badge: '-36% OFF',
          modelUsed: 'deterministic-fallback',
        }),
        { status: 200, headers: CORS_HEADERS }
      );
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const promptText = `You are a viral YouTube thumbnail director. For the product "${title}" (Price: $${price}, Original: $${origPrice}), generate:
1. headline: A bold 2-3 word curiosity-gap hook headline for a high-CTR YouTube thumbnail (e.g., "GAME CHANGER!", "NEXT-LEVEL TECH!", "ABSOLUTE BEAST!", "MUST-HAVE GEAR!"). Max 3 words, uppercase.
2. subheadline: A 2-4 word supporting benefit (e.g., "ULTRA PRECISION", "UNCOMPROMISING POWER").
3. badge: Discount badge text (e.g., "-35% OFF").

Return JSON with keys: headline, subheadline, badge.`;

    let resultJson = null;
    let modelUsed = 'gemini-2.5-pro';

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-pro',
        contents: promptText,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: { type: Type.STRING },
              subheadline: { type: Type.STRING },
              badge: { type: Type.STRING },
            },
            required: ['headline', 'subheadline', 'badge'],
          },
        },
      });
      if (response.text) {
        resultJson = JSON.parse(response.text);
      }
    } catch (err: any) {
      console.warn('[THUMBNAIL-PLAN] Pro model failed, falling back to gemini-2.5-flash:', err);
      modelUsed = 'gemini-2.5-flash';
      const fallbackRes = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: promptText,
        config: {
          responseMimeType: 'application/json',
        },
      });
      if (fallbackRes.text) {
        resultJson = JSON.parse(fallbackRes.text);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        headline: resultJson?.headline || 'GAME CHANGER!',
        subheadline: resultJson?.subheadline || title.slice(0, 30),
        badge: resultJson?.badge || '-36% OFF',
        modelUsed,
      }),
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        success: false,
        error: err?.message || 'Failed to generate thumbnail plan',
      }),
      { status: 500, headers: CORS_HEADERS }
    );
  }
}

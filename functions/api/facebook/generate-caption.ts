import { GoogleGenAI } from '@google/genai';

type FacebookPublishMode = 'fb_reel' | 'feed_link' | 'multi_photo';

function buildSystemInstruction(pageHandle: string): string {
  const safeHandle = (pageHandle || '@Dbuystore').trim().slice(0, 80) || '@Dbuystore';
  return `You are a viral Facebook Reels copywriter for an e-commerce store (${safeHandle}, e.g., @Dbuystore). Generate a high-retention Facebook Reels caption for the product below that maximizes organic reach, stops the scroll, and drives clicks or DM inquiries without sounding like a generic catalog listing.
Rules by publishing mode:
- If publish_mode is 'fb_reel':
  1. Line 1 (HOOK): 1 punchy, curiosity- or emotion-driven sentence (max 80 chars) visible before 'See more'. Never start with 'Elevate your everyday routine' or 'Thoughtfully crafted'.
  2. BODY: 2 short paragraphs (1-2 sentences each) focusing on a real everyday pain point, contrast, or payoff.
  3. OFFER & CTA: Natural mention of the product benefit + clear action (e.g., comment a keyword for details or tap the link/bio depending on placement).
  4. ENGAGEMENT: 1 simple question that prompts fast comments.
  5. HASHTAGS: 3-5 targeted hashtags at the end.
- If publish_mode is 'feed_link' or 'multi_photo': keep it concise, scannable, and conversion-focused with the product link/CTA.
Formatting constraints: use at most 3-5 relevant emojis, leave blank lines between short blocks, and output ONLY the final caption text—no labels, headings, or explanations.`;
}

function extractInteractionText(interaction: any): string {
  if (typeof interaction?.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
  const chunks: string[] = [];
  for (const step of steps) {
    if (step?.type !== 'model_output') continue;
    if (typeof step.text === 'string') {
      chunks.push(step.text);
    } else if (Array.isArray(step.content)) {
      for (const block of step.content) {
        if (block?.type === 'text' && typeof block.text === 'string') {
          chunks.push(block.text);
        }
      }
    }
  }
  return chunks.join('').trim();
}

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
};

export async function onRequestPost(context: any) {
  try {
    const env = context.env || {};
    const apiKey = String(env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return new Response(
        JSON.stringify({ success: false, error: 'GEMINI_API_KEY is not configured on the server.' }),
        { status: 503, headers: CORS_HEADERS }
      );
    }

    const body = await context.request.json().catch(() => ({}));
    const rawMode = String(body.publish_mode || body.publishMode || 'fb_reel').trim();
    const publishMode: FacebookPublishMode =
      rawMode === 'feed_link' || rawMode === 'multi_photo' || rawMode === 'fb_reel'
        ? rawMode
        : 'fb_reel';

    const pageHandle = String(body.page_handle || '@Dbuystore').trim().slice(0, 80) || '@Dbuystore';
    const storeDomain = String(body.store_domain || 'dbuystore.com').trim().slice(0, 120) || 'dbuystore.com';
    const productTitle = String(body.product_title || body.productTitle || '').trim().slice(0, 240);
    const productUrl = String(body.product_url || body.productUrl || '').trim().slice(0, 400);
    const offerOrNotes = String(body.offer_or_notes || body.offerOrNotes || '').trim().slice(0, 500);
    const productPrice = body.product_price != null && Number(body.product_price) > 0
      ? `$${Number(body.product_price).toFixed(2)}`
      : '';
    const productOrigPrice = body.product_orig_price != null && Number(body.product_orig_price) > 0
      ? `$${Number(body.product_orig_price).toFixed(2)}`
      : '';
    const productDescription = String(body.product_description || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 900);
    const productFeatures = Array.isArray(body.product_features)
      ? body.product_features.map((f: any) => String(f || '').trim()).filter(Boolean).slice(0, 8)
      : [];
    const language = body.language === 'ka' ? 'Georgian (ქართული)' : 'English';
    const variationSeed = Number.isFinite(Number(body.variation_index))
      ? Number(body.variation_index)
      : Math.floor(Math.random() * 1000);

    if (!productTitle) {
      return new Response(
        JSON.stringify({ success: false, error: 'product_title is required to generate a caption.' }),
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const promptLines = [
      `publish_mode: ${publishMode}`,
      `page_handle: ${pageHandle}`,
      `store_domain: ${storeDomain}`,
      `product_title: ${productTitle}`,
      productUrl ? `product_url: ${productUrl}` : '',
      productPrice ? `price: ${productPrice}${productOrigPrice ? ` (was ${productOrigPrice})` : ''}` : '',
      offerOrNotes ? `offer_or_notes: ${offerOrNotes}` : '',
      productDescription ? `product_details: ${productDescription}` : '',
      productFeatures.length > 0 ? `key_features: ${productFeatures.join(' | ')}` : '',
      `output_language: ${language}`,
      `angle_variation_number: ${variationSeed} (use a fresh, unique hook angle each time)`,
    ].filter(Boolean);

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const interaction: any = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: buildSystemInstruction(pageHandle),
      input: promptLines.join('\n'),
      store: false,
    });

    const captionText = extractInteractionText(interaction)
      .replace(/^```(?:text|markdown)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();

    if (!captionText) {
      return new Response(
        JSON.stringify({ success: false, error: 'The caption generator returned an empty response.' }),
        { status: 502, headers: CORS_HEADERS }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        caption: captionText,
        publish_mode: publishMode,
        modelUsed: 'gemini-helium',
      }),
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err: any) {
    const status = err?.status === 429 ? 429 : err?.status === 403 ? 403 : 502;
    return new Response(
      JSON.stringify({ success: false, error: err?.message || 'Failed to generate Facebook caption.' }),
      { status, headers: CORS_HEADERS }
    );
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 200,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}

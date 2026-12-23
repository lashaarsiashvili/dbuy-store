import { GoogleGenAI } from '@google/genai';

type FacebookPublishMode = 'fb_reel' | 'feed_link' | 'multi_photo';
type ShortFormPlatform = 'fb_reels' | 'yt_shorts' | 'tiktok';
type CaptionVibe = 'bold' | 'playful' | 'luxury' | 'tech-drop';

function formatOfferPrice(priceRaw: any, origPriceRaw: any, customOffer: string): string {
  const custom = (customOffer || '').trim();
  const price = priceRaw != null && Number(priceRaw) > 0 ? Number(priceRaw) : 0;
  const orig = origPriceRaw != null && Number(origPriceRaw) > 0 ? Number(origPriceRaw) : 0;

  let base = '';
  if (price > 0) {
    const formattedPrice = Number.isInteger(price) ? `$${price}` : `$${price.toFixed(2)}`;
    if (orig > price) {
      const pct = Math.round(((orig - price) / orig) * 100);
      base = pct >= 5 ? `${formattedPrice} (${pct}% OFF)` : `${formattedPrice} (was $${Number.isInteger(orig) ? orig : orig.toFixed(2)})`;
    } else {
      base = formattedPrice;
    }
  }

  if (custom && base) return `${base} • ${custom}`;
  return custom || base;
}

const UNIVERSAL_REELS_HASHTAGS = ['#ReelsDeals', '#ViralFinds', '#TrendingNow', '#FYP'];
const SPAM_OR_GENERIC_HASHTAGS = new Set([
  'fyp', 'foryou', 'foryoupage', 'viral', 'viralfinds', 'viralpost', 'viralvideos', 'viralreels',
  'reels', 'reel', 'reelsdeals', 'reelsvideo', 'reelsinstagram', 'trending', 'trendingnow', 'trendingreels',
  'shorts', 'ytshorts', 'youtubeshorts', 'tiktok', 'tiktokmademebuyit', 'instagood', 'explore', 'explorepage',
  'follow', 'followme', 'followforfollow', 'f4f', 'like', 'likeforlike', 'like4like', 'l4l',
  'sale', 'deal', 'deals', 'discount', 'promo', 'shopping', 'shop', 'shopnow', 'buynow', 'musthave',
  'dbuystore', 'dbuy', 'store', 'online', 'onlineshopping', 'gadgets', 'techfinds',
]);

function normalizeShortFormCaptionOutput(
  rawCaption: string,
  platform: ShortFormPlatform,
  productTitle: string
): string {
  const universalTags =
    platform === 'yt_shorts'
      ? ['#Shorts', ...UNIVERSAL_REELS_HASHTAGS]
      : [...UNIVERSAL_REELS_HASHTAGS];
  const maxTotal = 6;
  const productTagSlots = Math.max(0, maxTotal - universalTags.length);
  const tagRegex = /#[A-Za-z][A-Za-z0-9_]{1,30}/g;
  const foundTags: string[] = [];
  const bodyLines: string[] = [];

  for (const rawLine of rawCaption.replace(/\r\n/g, '\n').split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const matches = line.match(tagRegex) || [];
    if (matches.length > 0) {
      foundTags.push(...matches);
      const stripped = line.replace(tagRegex, '').replace(/\s{2,}/g, ' ').trim();
      if (stripped && !/^[,;|•·\-–—]+$/.test(stripped)) {
        bodyLines.push(stripped);
      }
    } else {
      bodyLines.push(line);
    }
  }

  const titleWords = productTitle
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
  const seen = new Set(universalTags.map((t) => t.replace(/^#+/, '').toLowerCase()));
  const productTags: string[] = [];

  for (const tag of foundTags) {
    if (productTags.length >= productTagSlots) break;
    const key = tag.replace(/^#+/, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
    if (!key || key.length < 4 || seen.has(key) || SPAM_OR_GENERIC_HASHTAGS.has(key)) continue;
    const relevant = titleWords.some((w) => key.includes(w) || (w.length >= 5 && key.includes(w.slice(0, 5))));
    if (!relevant) continue;
    seen.add(key);
    productTags.push(tag);
  }

  const finalTags = [...productTags, ...universalTags].slice(0, maxTotal).join(' ');
  const cleanBody = bodyLines.slice(0, 2).join('\n').trim();
  return cleanBody ? `${cleanBody}\n${finalTags}` : finalTags;
}

function buildShortFormSystemInstruction(
  pageHandle: string,
  includeDirectLinkOnTikTok: boolean,
  platform: ShortFormPlatform
): string {
  const safeHandle = (pageHandle || '@Dbuystore').trim().slice(0, 80) || '@Dbuystore';
  const requiredTags =
    platform === 'yt_shorts'
      ? '#Shorts #ReelsDeals #ViralFinds #TrendingNow #FYP'
      : '#ReelsDeals #ViralFinds #TrendingNow #FYP';
  return `You are a creative short-form ad copywriter for Facebook Reels, YouTube Shorts, and TikTok (${safeHandle}). Write a punchy, stylish, high-converting caption that keeps the video unobstructed and makes the link easy to spot.

Rules:
- Length: strictly 2 to 3 short lines (max 220 chars excluding URL).
- Line 1: Bold hook + 1 visual anchor emoji + micro-spec/price separated by " • " (no catalog clichés like "Elevate your everyday routine", "Thoughtfully crafted", or spec lists).
- Line 2: Clean CTA + exact product_url (for fb_reels & yt_shorts; for tiktok, ${includeDirectLinkOnTikTok ? 'include the exact product_url because direct link is explicitly requested' : 'use a short CTA + bio/comment cue without pasting a raw URL'}).
- Line 3: 1-2 relevant product-specific hashtags (if relevant) plus these universal discovery tags: ${requiredTags} (max 6 total hashtags, no duplicates, no spammy tags).
- Match the requested vibe (bold | playful | luxury | tech-drop) and output_language.
- Never output headings, labels, or explanations—return only the ready-to-post caption.`;
}

function buildFeedSystemInstruction(pageHandle: string): string {
  const safeHandle = (pageHandle || '@Dbuystore').trim().slice(0, 80) || '@Dbuystore';
  return `You are a conversion-focused e-commerce copywriter for ${safeHandle}. Keep the caption concise, scannable, and conversion-focused with the exact product URL and clear CTA. Avoid catalog clichés like "Elevate your everyday routine" or "Thoughtfully crafted". Output ONLY the final caption text—no labels, headings, or explanations.`;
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

    const rawPlatform = String(body.platform || '').trim().toLowerCase();
    const platform: ShortFormPlatform | null =
      rawPlatform === 'fb_reels' || rawPlatform === 'fb_reel'
        ? 'fb_reels'
        : rawPlatform === 'yt_shorts' || rawPlatform === 'youtube_shorts'
        ? 'yt_shorts'
        : rawPlatform === 'tiktok'
        ? 'tiktok'
        : publishMode === 'fb_reel'
        ? 'fb_reels'
        : null;

    const rawVibe = String(body.vibe || 'bold').trim().toLowerCase();
    const vibe: CaptionVibe =
      rawVibe === 'playful' || rawVibe === 'luxury' || rawVibe === 'tech-drop' || rawVibe === 'bold'
        ? rawVibe
        : 'bold';

    const includeDirectLink = Boolean(body.include_direct_link ?? body.includeDirectLink);
    const pageHandle = String(body.page_handle || '@Dbuystore').trim().slice(0, 80) || '@Dbuystore';
    const storeDomain = String(body.store_domain || 'dbuystore.com').trim().slice(0, 120) || 'dbuystore.com';
    const productTitle = String(body.product_title || body.productTitle || '').trim().slice(0, 240);
    const productUrl = String(body.product_url || body.productUrl || '').trim().slice(0, 400);
    const offerOrNotes = String(body.offer || body.offer_or_notes || body.offerOrNotes || '').trim().slice(0, 500);
    const formattedOffer = formatOfferPrice(body.product_price, body.product_orig_price, offerOrNotes);
    const productDescription = String(body.product_description || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 500);
    const productFeatures = Array.isArray(body.product_features)
      ? body.product_features.map((f: any) => String(f || '').trim()).filter(Boolean).slice(0, 5)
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

    const isShortForm = Boolean(platform);
    const systemInstruction = isShortForm
      ? buildShortFormSystemInstruction(pageHandle, includeDirectLink, platform!)
      : buildFeedSystemInstruction(pageHandle);

    const promptLines = isShortForm
      ? [
          `Platform: ${platform}`,
          `Product: ${productTitle}`,
          formattedOffer ? `Offer / Price: ${formattedOffer}` : '',
          productUrl ? `Link: ${productUrl}` : '',
          `Vibe: ${vibe}`,
          platform === 'tiktok'
            ? `Direct Link Requested: ${includeDirectLink ? 'yes' : 'no (use bio/comment cue)'}`
            : '',
          productFeatures.length > 0 ? `Micro-spec hint (pick at most 1 short phrase): ${productFeatures.join(' | ')}` : '',
          productDescription ? `Context: ${productDescription}` : '',
          `Store: ${storeDomain}`,
          `Output Language: ${language}`,
          `Angle Variation: ${variationSeed} (use a fresh, distinct hook)`,
        ].filter(Boolean)
      : [
          `publish_mode: ${publishMode}`,
          `page_handle: ${pageHandle}`,
          `store_domain: ${storeDomain}`,
          `product_title: ${productTitle}`,
          productUrl ? `product_url: ${productUrl}` : '',
          formattedOffer ? `offer_or_price: ${formattedOffer}` : '',
          productDescription ? `product_details: ${productDescription}` : '',
          productFeatures.length > 0 ? `key_features: ${productFeatures.join(' | ')}` : '',
          `output_language: ${language}`,
          `angle_variation_number: ${variationSeed}`,
        ].filter(Boolean);

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const interaction: any = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: promptLines.join('\n'),
      store: false,
    });

    const rawCaptionText = extractInteractionText(interaction)
      .replace(/^```(?:text|markdown)?\s*/i, '')
      .replace(/\s*```$/, '')
      .replace(/\n{3,}/g, '\n')
      .trim();

    if (!rawCaptionText) {
      return new Response(
        JSON.stringify({ success: false, error: 'The caption generator returned an empty response.' }),
        { status: 502, headers: CORS_HEADERS }
      );
    }

    const captionText = isShortForm && platform
      ? normalizeShortFormCaptionOutput(rawCaptionText, platform, productTitle)
      : rawCaptionText;

    return new Response(
      JSON.stringify({
        success: true,
        caption: captionText,
        publish_mode: publishMode,
        platform: platform || undefined,
        vibe: isShortForm ? vibe : undefined,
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

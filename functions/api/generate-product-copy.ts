import { GoogleGenAI } from '@google/genai';
import { getOrderCorsHeaders } from '../_helpers/ordersDb';

export const onRequestOptions = async (context: { request: Request }) => {
  const corsHeaders = getOrderCorsHeaders(context.request);
  return new Response(null, { status: 204, headers: corsHeaders });
};

function jsonResponse(data: any, corsHeaders: Record<string, string>, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

type InlineImagePart = {
  type: 'image';
  mime_type: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
  data: string;
};

type TextPart = {
  type: 'text';
  text: string;
};

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const BANNED_BOILERPLATE_REGEX =
  /experience the perfect harmony|engineered to perfection|elevates? your (?:daily|everyday) routine|designed for (?:those who refuse to compromise|discerning shoppers)|seamless blend of style and functionality/i;

function containsNonEnglishScript(text: string): boolean {
  return /[\u10A0-\u10FF\u1C90-\u1CBF\u2D00-\u2D2F\u0400-\u04FF\u0530-\u058F\u0590-\u05FF\u0600-\u06FF\u0370-\u03FF\u0900-\u097F\u0E00-\u0E7F\u1100-\u11FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/.test(
    text
  );
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function parseDataUrlImage(dataUrl: string): InlineImagePart | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match?.[1] || !match[2]) return null;
  const rawMime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  if (!ALLOWED_IMAGE_MIMES.has(rawMime)) return null;
  return {
    type: 'image',
    mime_type: rawMime as InlineImagePart['mime_type'],
    data: match[2],
  };
}

async function fetchImageInlinePart(rawUrl: string, requestUrl: string): Promise<InlineImagePart | null> {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('data:image/')) {
    return parseDataUrlImage(trimmed);
  }

  let resolvedUrl = trimmed;
  if (trimmed.startsWith('/')) {
    try {
      resolvedUrl = new URL(trimmed, requestUrl).toString();
    } catch {
      return null;
    }
  }

  if (!/^https?:\/\//i.test(resolvedUrl)) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(resolvedUrl, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; DBUYStore/1.0)',
        Accept: 'image/webp,image/png,image/jpeg,image/gif,*/*;q=0.8',
      },
      redirect: 'follow',
    });
    if (!res.ok) return null;

    const rawCt = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const mimeType = rawCt === 'image/jpg' ? 'image/jpeg' : rawCt;
    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) return null;

    const buf = await res.arrayBuffer();
    if (!buf || buf.byteLength < 256 || buf.byteLength > 3_500_000) return null;

    return {
      type: 'image',
      mime_type: mimeType as InlineImagePart['mime_type'],
      data: uint8ArrayToBase64(new Uint8Array(buf)),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function stripMarkdownFences(raw: string): string {
  return raw
    .replace(/^```(?:json|markdown|text)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function extractDelimitedSection(raw: string, startMarker: string, endMarker: string): string {
  const escStart = startMarker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escEnd = endMarker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exactMatch = raw.match(new RegExp(`${escStart}\\s*([\\s\\S]*?)\\s*${escEnd}`, 'i'));
  if (exactMatch?.[1]) {
    return stripMarkdownFences(exactMatch[1]).trim();
  }
  const fallbackMatch = raw.match(
    new RegExp(`${escStart}\\s*([\\s\\S]*?)(?=\\s*===[A-Z0-9_]+_(?:START|END)===|$)`, 'i')
  );
  return fallbackMatch?.[1] ? stripMarkdownFences(fallbackMatch[1]).trim() : '';
}

function enforceMaxTenLines(text: string): string {
  const rawLines = text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (rawLines.length === 0) return '';
  if (rawLines.length <= 10) {
    return rawLines.join('\n\n').split('\n').slice(0, 10).join('\n');
  }
  return rawLines.slice(0, 10).join('\n');
}

function parseConciseFeatures(rawBlock: string): string[] {
  const lines = rawBlock
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) =>
      line
        .replace(/^\s*(?:\d+[.):-]\s*|[-*•]+\s*)/, '')
        .replace(/^["'`]+|["'`]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((line) => line.length >= 6);

  return lines.slice(0, 4).map((item) => {
    if (item.length <= 82) return item;
    const sliced = item.slice(0, 79);
    const lastSpace = sliced.lastIndexOf(' ');
    return (lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced).trim();
  });
}

function normalizeYouTubeTags(raw: string, title: string, category: string): string {
  const cleaned = stripMarkdownFences(raw)
    .replace(/\r?\n+/g, ', ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/^,+|,+$/g, '')
    .trim();
  if (!cleaned) return '';
  const parts = cleaned
    .split(',')
    .map((s) => s.replace(/^(?:[-*•]+|\d+[.)])\s*/, '').replace(/^["'`]+|["'`]+$/g, '').trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const p of parts) {
    const key = p.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(p);
    }
  }
  if (!seen.has('#shorts') && !seen.has('shorts')) {
    deduped.push('#Shorts');
  }
  if (/tech|gadget|electronic|audio|headphone|smart|gaming|usb|charger|watch|camera|keyboard|mouse/i.test(`${title} ${category}`) && !seen.has('#techfinds')) {
    deduped.push('#TechFinds');
  }
  return deduped.join(', ');
}

function normalizeSocialHashtags(raw: string): string {
  const cleaned = stripMarkdownFences(raw)
    .replace(/,/g, ' ')
    .replace(/\r?\n+/g, ' ')
    .trim();
  if (!cleaned) return '';
  const tokens = cleaned
    .split(/\s+/)
    .map((t) => t.replace(/^[-*•]+/, '').trim())
    .filter(Boolean)
    .map((t) => `#${t.replace(/^#+/, '').replace(/[^a-zA-Z0-9_]/g, '')}`)
    .filter((t) => t.length > 1);
  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const t of tokens) {
    const key = t.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(t);
    }
  }
  return deduped.join(' ');
}

function cleanSlug(text: string): string {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/(\d)\.(\d)/g, '$1-$2')
    .replace(/[&/+]+/g, ' ')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const LUXURY_COPY_SYSTEM_INSTRUCTION = `You are the senior editorial copywriter and viral search strategist for DBUY Store — a luxury tech & lifestyle boutique.

CRITICAL NON-NEGOTIABLE RULES:
1. ENGLISH ONLY: Write 100% in fluent, refined American/Global English. NEVER output Georgian (ა-ჰ), Cyrillic, Arabic, CJK, or any non-English characters.
2. STRICT GROUNDING: Ground EVERY sentence, specification, and feature strictly in:
   (a) The exact Product Title provided,
   (b) Live Google Search web research verifying real specifications, materials, battery, compatibility, and dimensions for this exact model, and
   (c) Direct visual inspection of the attached product photos (materials, finish, ports, controls, display, accessories).
3. ZERO GENERIC BOILERPLATE: NEVER write generic templates such as "Experience the perfect harmony...", "Engineered to perfection...", "Elevates your daily routine...", or "Designed for discerning shoppers...". NEVER invent features belonging to another product category.
4. EDITORIAL DESCRIPTION FORMAT: Refined luxury-store prose — tactile, architectural, informative, confident — MAXIMUM 10 lines total (2–3 tight editorial paragraphs or concise lines, no walls of text, no title repetition at the start, no SKU/shipping boilerplate).
5. FOUR KEY FEATURES (1–4): Output exactly 4 lines, each a crisp single-line spec/hook (32 to 68 characters max, no multi-sentence explanations) so each fits cleanly on one line without clipping.
6. STRICT DELIMITED OUTPUT: Return ONLY the four exact delimited blocks requested below.`;

function buildLuxuryPrompt(params: {
  title: string;
  category: string;
  price?: number;
  specs?: string[];
  existingDescription?: string;
  photoCount: number;
}): string {
  const specsList = Array.isArray(params.specs)
    ? params.specs.filter((s) => typeof s === 'string' && s.trim() && !/^(?:source|origin):/i.test(s.trim())).slice(0, 12)
    : [];

  const existingRef = (params.existingDescription || '').trim();
  const safeDescRef = existingRef
    ? containsNonEnglishScript(existingRef)
      ? `[Reference specs translated for factual context only — write 100% in English]: ${existingRef.slice(0, 1500)}`
      : existingRef.slice(0, 1500)
    : '(None provided)';

  return `Inspect the ${params.photoCount} attached product image(s), use Google Search to verify exact real-world specs for this product, and write grounded luxury editorial copy.

Exact Product Title (verbatim, never modify): ${params.title}
Category: ${params.category}
${params.price ? `Retail Price: $${params.price}` : ''}
${specsList.length > 0 ? `Existing Specs:\n- ${specsList.join('\n- ')}` : ''}
Reference Context: ${safeDescRef}

Return strictly these four blocks in ENGLISH ONLY:

===DESCRIPTION_START===
Write refined, luxury editorial product copy strictly grounded in this product's verified specs and visual finish. Maximum 10 lines total (concise paragraphs, zero generic filler, zero title repetition at the start).
===DESCRIPTION_END===

===FEATURES_START===
1. Short single-line grounded spec or luxury hook (max 68 chars)
2. Short single-line grounded spec or material finish (max 68 chars)
3. Short single-line grounded performance or connectivity fact (max 68 chars)
4. Short single-line grounded usability or design advantage (max 68 chars)
===FEATURES_END===

===YOUTUBE_TAGS_START===
Provide 14 to 18 high-intent YouTube SEO & Shorts tags on one comma-separated line specific to this exact item, including #Shorts.
===YOUTUBE_TAGS_END===

===SOCIAL_HASHTAGS_START===
Provide 14 to 18 TikTok, Instagram Reels, and Facebook hashtags on one space-separated line (each starting with #) tailored to this exact item.
===SOCIAL_HASHTAGS_END===`;
}

function extractInteractionText(interaction: any): string {
  if (typeof interaction?.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  if (Array.isArray(interaction?.steps)) {
    const parts: string[] = [];
    for (const step of interaction.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block?.type === 'text' && typeof block.text === 'string' && block.text.trim()) {
            parts.push(block.text.trim());
          }
        }
      }
    }
    return parts.join('\n\n').trim();
  }
  return '';
}

function extractDiagnosticError(err: any): { status: number; message: string } {
  const rawMsg = String(err?.message || err?.error?.message || err || 'Generation error').trim();
  let status = Number(err?.status || err?.statusCode || err?.code || err?.error?.code);
  if (!Number.isFinite(status) || status < 100 || status > 599) {
    const m = rawMsg.match(/\b(400|401|403|404|408|409|429|500|502|503|504)\b/);
    status = m ? Number(m[1]) : 500;
  }
  return { status, message: rawMsg.slice(0, 400) };
}

export const onRequestPost = async (context: { request: Request; env: any }) => {
  const corsHeaders = getOrderCorsHeaders(context.request);
  try {
    const env = context.env || {};
    const body: any = await context.request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return jsonResponse({ success: false, error: 'Invalid JSON request body' }, corsHeaders, 400);
    }

    const rawTitle = String(body.title || body.titleKa || '').trim();
    const category = String(body.category || 'Electronics').trim();
    const price = typeof body.price === 'number' ? body.price : Number(body.price) || undefined;
    const rawImages: string[] = Array.isArray(body.images)
      ? body.images.filter((u: unknown): u is string => typeof u === 'string' && u.trim().length > 0).slice(0, 5)
      : [];
    const specs: string[] = Array.isArray(body.specs) ? body.specs : [];
    const existingDescription = typeof body.existingDescription === 'string' ? body.existingDescription : '';

    if (!rawTitle && rawImages.length === 0) {
      return jsonResponse(
        { success: false, error: 'Provide a product title or at least one product image.' },
        corsHeaders,
        400
      );
    }

    const rawKey = env.GEMINI_API_KEY || env.GOOGLE_API_KEY || env.VITE_GEMINI_API_KEY || '';
    const apiKey = rawKey && rawKey !== 'MY_GEMINI_API_KEY' ? String(rawKey).trim() : '';
    if (!apiKey) {
      return jsonResponse(
        { success: false, error: 'Gemini API key is not configured on the server.' },
        corsHeaders,
        500
      );
    }

    const fetchedParts = await Promise.all(
      rawImages.map((imgUrl) => fetchImageInlinePart(imgUrl, context.request.url))
    );
    const imageParts = fetchedParts.filter((p): p is InlineImagePart => p !== null);

    const promptText = buildLuxuryPrompt({
      title: rawTitle || 'Identified Product from Photos',
      category,
      price,
      specs,
      existingDescription,
      photoCount: imageParts.length,
    });

    const inputParts: Array<InlineImagePart | TextPart> = [...imageParts, { type: 'text', text: promptText }];

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { timeout: 22000, headers: { 'User-Agent': 'aistudio-build' } },
    });

    const attempts: Array<{ model: string; useSearch: boolean }> = [
      { model: 'gemini-4-hydrogen', useSearch: true },
      { model: 'gemini-helium', useSearch: true },
      { model: 'gemini-4-hydrogen', useSearch: false },
      { model: 'gemini-helium', useSearch: false },
    ];

    let lastStatus = 502;
    let lastError = 'Grounded copy generation failed.';

    for (const attempt of attempts) {
      try {
        const interaction: any = await ai.interactions.create({
          model: attempt.model,
          system_instruction: LUXURY_COPY_SYSTEM_INSTRUCTION,
          input: inputParts as any,
          ...(attempt.useSearch ? { tools: [{ type: 'google_search' }] } : {}),
          store: false,
        });

        const rawText = extractInteractionText(interaction);
        if (!rawText) {
          lastStatus = 502;
          lastError = `Empty response from ${attempt.model}`;
          continue;
        }

        const rawDesc = extractDelimitedSection(rawText, '===DESCRIPTION_START===', '===DESCRIPTION_END===');
        const rawFeat = extractDelimitedSection(rawText, '===FEATURES_START===', '===FEATURES_END===');
        const rawYt = extractDelimitedSection(rawText, '===YOUTUBE_TAGS_START===', '===YOUTUBE_TAGS_END===');
        const rawSocial = extractDelimitedSection(rawText, '===SOCIAL_HASHTAGS_START===', '===SOCIAL_HASHTAGS_END===');

        const descriptionEn = enforceMaxTenLines(rawDesc);
        const featuresEn = parseConciseFeatures(rawFeat);
        const youtubeTags = normalizeYouTubeTags(rawYt, rawTitle, category);
        const socialHashtags = normalizeSocialHashtags(rawSocial);

        if (!descriptionEn || featuresEn.length < 4 || !youtubeTags || !socialHashtags) {
          lastStatus = 502;
          lastError = 'Model output missed required grounded copy sections.';
          continue;
        }

        if (
          containsNonEnglishScript(descriptionEn) ||
          featuresEn.some((f) => containsNonEnglishScript(f)) ||
          containsNonEnglishScript(youtubeTags)
        ) {
          lastStatus = 422;
          lastError = 'Rejected non-English output; English only is required.';
          continue;
        }

        if (BANNED_BOILERPLATE_REGEX.test(descriptionEn) || featuresEn.some((f) => BANNED_BOILERPLATE_REGEX.test(f))) {
          lastStatus = 422;
          lastError = 'Rejected generic boilerplate phrasing; retrying grounded synthesis.';
          continue;
        }

        return jsonResponse(
          {
            success: true,
            data: {
              titleEn: rawTitle,
              descriptionEn,
              featuresEn,
              youtubeTags,
              socialHashtags,
              customSlug: cleanSlug(rawTitle),
              modelUsed: attempt.model,
              grounded: attempt.useSearch,
              photoCountUsed: imageParts.length,
            },
          },
          corsHeaders,
          200
        );
      } catch (err: any) {
        const diag = extractDiagnosticError(err);
        lastStatus = diag.status;
        lastError = diag.message;
      }
    }

    return jsonResponse({ success: false, error: lastError, status: lastStatus }, corsHeaders, lastStatus >= 400 ? lastStatus : 502);
  } catch (err: any) {
    return jsonResponse(
      { success: false, error: err?.message || 'Unexpected error in luxury copy generator' },
      corsHeaders,
      500
    );
  }
};

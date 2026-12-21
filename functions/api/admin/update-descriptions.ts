import { GoogleGenAI } from '@google/genai';
import { verifyAdminRequestDetailed, getOrderCorsHeaders } from '../../_helpers/ordersDb';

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
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      Pragma: 'no-cache',
      Expires: '0',
    },
  });
}

function extractDiagnosticError(err: any): { status: number; message: string } {
  const rawMsg = String(err?.message || err?.error?.message || err || 'Unknown error').trim();
  let status = Number(err?.status || err?.statusCode || err?.code || err?.error?.code);

  if (!Number.isFinite(status) || status < 100 || status > 599) {
    const statusMatch = rawMsg.match(/\b(400|401|403|404|408|409|429|500|502|503|504)\b/);
    status = statusMatch ? Number(statusMatch[1]) : 500;
  }

  let message = rawMsg;
  const jsonStart = rawMsg.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(rawMsg.slice(jsonStart));
      const nestedErr = parsed?.error || parsed;
      if (nestedErr?.code && Number(nestedErr.code) >= 100 && Number(nestedErr.code) <= 599) {
        status = Number(nestedErr.code);
      }
      if (typeof nestedErr?.message === 'string' && nestedErr.message.trim()) {
        message = nestedErr.message.trim();
      }
    } catch {
      // Keep original message
    }
  }

  if (status === 429 && !/quota|rate|exhausted|429|limit/i.test(message)) {
    message = `Rate limit / quota exceeded (429): ${message}`;
  }

  return { status, message: message.slice(0, 500) };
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

function isTransientStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

async function sleep(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function isHardQuotaError(status: number, message: string): boolean {
  return (
    status === 429 &&
    /exceeded your current quota|billing|plan and billing|requests per day|rate limit exceeded for model|please retry in \d+[hm]/i.test(
      message
    )
  );
}

function isModelDailyQuotaError(message: string): boolean {
  return /rate limit exceeded for model|requests per day|per day on free tier|please retry in \d+h/i.test(
    message
  );
}

const ENGLISH_COPYWRITER_SYSTEM_INSTRUCTION = `You are a senior e-commerce conversion copywriter and viral social SEO strategist for DBUY Store.
CRITICAL RULES:
1. OUTPUT LANGUAGE: Write 100% in clean, natural, fluent, conversion-focused AMERICAN/GLOBAL ENGLISH ONLY.
2. FORBIDDEN LANGUAGES: NEVER output Georgian script (Mkhedruli ა-ჰ, Asomtavruli, Mtavruli), Cyrillic, Armenian, Hebrew, Arabic, Greek, CJK, Hangul, Kana, or any non-English words or mixed-language text. Even if the product title or reference description contains Georgian or another language, extract factual specs only and write the entire response strictly in English.
3. TITLE INTEGRITY: Never alter, rewrite, or suggest changing the product title. Never start the description by repeating the raw keyword-stuffed title, and never include SKU/price/shipping boilerplate.
4. VERIFIED ACCURACY: Use Google Search grounding when available to verify real specs, materials, dimensions, compatibility, and features. Zero exaggerated or fabricated claims, zero generic template filler.
5. STRICT OUTPUT FORMAT: Return ONLY the three exact delimited blocks (===DESCRIPTION_START===...===DESCRIPTION_END===, ===YOUTUBE_TAGS_START===...===YOUTUBE_TAGS_END===, ===SOCIAL_HASHTAGS_START===...===SOCIAL_HASHTAGS_END===) with no introductory or concluding conversational text.`;

function buildDescriptionAndTagsPrompt(prodTitle: string, prodCategory: string, existingDesc: string): string {
  const hasNonLatin = containsNonEnglishScript(existingDesc);
  const referenceDesc = existingDesc
    ? hasNonLatin
      ? `[Reference specs in another language — translate factual specs ONLY and write 100% in English; NEVER output Georgian or non-English script]: ${existingDesc}`
      : existingDesc
    : '(None provided)';

  return `Analyze the product below and use Google Search grounding when available to verify specifications, materials, dimensions, compatibility, and real-world benefits.

Product Title (keep 100% verbatim in database, do NOT modify or rewrite): ${prodTitle}
Category: ${prodCategory}
Existing Description Reference: ${referenceDesc}

Generate all three blocks below strictly in ENGLISH ONLY:

===DESCRIPTION_START===
Write 2 to 3 clean, persuasive, conversion-focused English paragraphs tailored strictly to this exact product. Emphasize real-world benefits, build quality, and verified specs like leading global e-commerce brands. English ONLY — zero Georgian or non-English characters, zero conversational filler.
===DESCRIPTION_END===

===YOUTUBE_TAGS_START===
Provide 14 to 18 high-search-volume YouTube SEO & Shorts tags on one comma-separated line. Include exact product/model keywords, high-intent buyer search terms, plus viral discovery tags such as #Shorts and #TechFinds (or the strongest niche discovery tag for this category). English ONLY.
===YOUTUBE_TAGS_END===

===SOCIAL_HASHTAGS_START===
Provide 14 to 18 high-converting TikTok, Instagram Reels, and Facebook hashtags on one space-separated line (each tag starting with #). Mix broad viral reach hashtags (#TikTokMadeMeBuyIt #MustHave #ViralProducts #Unboxing) with niche buyer-intent hashtags specific to this item. English ONLY.
===SOCIAL_HASHTAGS_END===`;
}

function containsNonEnglishScript(text: string): boolean {
  return /[\u10A0-\u10FF\u1C90-\u1CBF\u2D00-\u2D2F\u0400-\u04FF\u0530-\u058F\u0590-\u05FF\u0600-\u06FF\u0370-\u03FF\u0900-\u097F\u0E00-\u0E7F\u1100-\u11FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/.test(
    text
  );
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

function isTechOrientedProduct(title: string, category: string): boolean {
  return /tech|gadget|electronic|audio|headphone|earbud|speaker|smart|gaming|usb|charger|watch|camera|led|lamp|keyboard|mouse|phone|computer|laptop|cable/i.test(
    `${title} ${category}`
  );
}

function normalizeYouTubeTags(raw: string, prodTitle = '', prodCategory = ''): string {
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
  if (isTechOrientedProduct(prodTitle, prodCategory) && !seen.has('#techfinds') && !seen.has('techfinds')) {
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

function parseGeneratedDescriptionAndTags(
  rawText: string,
  prodTitle = '',
  prodCategory = ''
): {
  ok: boolean;
  description: string;
  youtubeTags: string;
  socialHashtags: string;
  status?: number;
  error?: string;
} {
  const raw = stripMarkdownFences(rawText || '');
  if (!raw) {
    return {
      ok: false,
      description: '',
      youtubeTags: '',
      socialHashtags: '',
      status: 502,
      error: 'Model returned empty output.',
    };
  }

  let description = extractDelimitedSection(raw, '===DESCRIPTION_START===', '===DESCRIPTION_END===');
  let youtubeTags = extractDelimitedSection(raw, '===YOUTUBE_TAGS_START===', '===YOUTUBE_TAGS_END===');
  let socialHashtags = extractDelimitedSection(raw, '===SOCIAL_HASHTAGS_START===', '===SOCIAL_HASHTAGS_END===');

  if (!description && raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw);
      if (typeof parsed?.description === 'string') description = parsed.description.trim();
      if (Array.isArray(parsed?.youtubeTags)) youtubeTags = parsed.youtubeTags.join(', ');
      else if (typeof parsed?.youtubeTags === 'string') youtubeTags = parsed.youtubeTags.trim();
      if (Array.isArray(parsed?.socialHashtags)) socialHashtags = parsed.socialHashtags.join(' ');
      else if (typeof parsed?.socialHashtags === 'string') socialHashtags = parsed.socialHashtags.trim();
    } catch {
      // ignore invalid JSON fallback
    }
  }

  description = description.trim();
  youtubeTags = normalizeYouTubeTags(youtubeTags, prodTitle, prodCategory);
  socialHashtags = normalizeSocialHashtags(socialHashtags);

  if (description.length < 25) {
    return {
      ok: false,
      description,
      youtubeTags,
      socialHashtags,
      status: 502,
      error: 'Model output missing structured English description block.',
    };
  }

  if (
    containsNonEnglishScript(description) ||
    containsNonEnglishScript(youtubeTags) ||
    containsNonEnglishScript(socialHashtags)
  ) {
    return {
      ok: false,
      description: '',
      youtubeTags: '',
      socialHashtags: '',
      status: 422,
      error: 'Rejected non-English output: generated copy contained Georgian or non-Latin characters.',
    };
  }

  if (!youtubeTags || !socialHashtags) {
    return {
      ok: false,
      description,
      youtubeTags,
      socialHashtags,
      status: 502,
      error: 'Model output missing YouTube SEO tags or Social hashtags block.',
    };
  }

  return { ok: true, description, youtubeTags, socialHashtags };
}

async function generateDescriptionWithFallback(
  ai: GoogleGenAI,
  prompt: string,
  prodTitle: string,
  prodCategory: string
): Promise<{
  ok: boolean;
  description?: string;
  youtubeTags?: string;
  socialHashtags?: string;
  modelUsed?: string;
  grounded?: boolean;
  status: number;
  error?: string;
  attempts?: string[];
}> {
  const attempts: Array<{ model: string; useSearch: boolean }> = [
    { model: 'gemini-4-hydrogen', useSearch: true },
    { model: 'gemini-helium', useSearch: true },
    { model: 'gemini-4-hydrogen', useSearch: false },
    { model: 'gemini-helium', useSearch: false },
    { model: 'gemini-3.5-flash-lite', useSearch: false },
  ];

  const startedAt = Date.now();
  const TOTAL_BUDGET_MS = 26_000;
  let lastStatus = 500;
  let lastError = 'Gemini AI returned an empty description.';
  const exhaustedKeys = new Set<string>();
  const attemptTrace: string[] = [];

  for (const attempt of attempts) {
    const attemptKey = `${attempt.model}:${attempt.useSearch ? 'search' : 'plain'}`;
    if (exhaustedKeys.has(attemptKey)) continue;

    const elapsedMs = Date.now() - startedAt;
    const remainingMs = TOTAL_BUDGET_MS - elapsedMs;
    if (remainingMs < 2500) {
      lastStatus = lastStatus || 504;
      lastError = `Timed out before completing fallback chain (${lastError})`;
      break;
    }

    try {
      // maxRetries: 0 disables the SDK's hidden 33s internal retry loop so we stay well inside Cloudflare Worker limits
      const interaction: any = await ai.interactions.create(
        {
          model: attempt.model,
          input: prompt,
          system_instruction: ENGLISH_COPYWRITER_SYSTEM_INSTRUCTION,
          ...(attempt.useSearch ? { tools: [{ type: 'google_search' }] } : {}),
          store: false,
        },
        {
          maxRetries: 0,
          timeout: Math.min(11_000, remainingMs),
        } as any
      );

      if (interaction?.status === 'failed' || interaction?.error) {
        const diag = extractDiagnosticError(interaction?.error || interaction);
        lastStatus = diag.status || 502;
        lastError = `[${attempt.model}${attempt.useSearch ? '+search' : ''}] ${diag.message}`;
        attemptTrace.push(`${attemptKey} -> HTTP ${lastStatus}: ${diag.message}`);
        continue;
      }

      const rawText = extractInteractionText(interaction);
      const parsed = parseGeneratedDescriptionAndTags(rawText, prodTitle, prodCategory);
      if (parsed.ok) {
        return {
          ok: true,
          description: parsed.description,
          youtubeTags: parsed.youtubeTags,
          socialHashtags: parsed.socialHashtags,
          modelUsed: attempt.model,
          grounded: attempt.useSearch,
          status: 200,
          attempts: attemptTrace,
        };
      }

      lastStatus = parsed.status || 502;
      lastError = `[${attempt.model}${attempt.useSearch ? '+search' : ''}] ${parsed.error || 'Invalid output format.'}`;
      attemptTrace.push(`${attemptKey} -> HTTP ${lastStatus}: ${parsed.error || 'invalid output'}`);
    } catch (err: any) {
      const diag = extractDiagnosticError(err);
      lastStatus = diag.status;
      lastError = `[${attempt.model}${attempt.useSearch ? '+search' : ''}] ${diag.message}`;
      attemptTrace.push(`${attemptKey} -> HTTP ${diag.status}: ${diag.message}`);

      // Immediately stop on invalid API key / auth failure
      if (diag.status === 401 || (diag.status === 403 && /api.?key|permission/i.test(diag.message))) {
        return {
          ok: false,
          status: diag.status,
          error: lastError,
          attempts: attemptTrace,
        };
      }

      // If a model hit daily quota, skip both grounded and ungrounded for that model;
      // if grounded search quota was exceeded, only skip grounded for that model so ungrounded can still run.
      if (isHardQuotaError(diag.status, diag.message)) {
        exhaustedKeys.add(attemptKey);
        if (isModelDailyQuotaError(diag.message)) {
          exhaustedKeys.add(`${attempt.model}:plain`);
          exhaustedKeys.add(`${attempt.model}:search`);
        }
      } else if (diag.status === 400 || diag.status === 404) {
        exhaustedKeys.add(attemptKey);
      } else if (isTransientStatus(diag.status) && TOTAL_BUDGET_MS - (Date.now() - startedAt) > 4000) {
        await sleep(350);
      }
    }
  }

  return {
    ok: false,
    status: lastStatus,
    error: lastError,
    attempts: attemptTrace,
  };
}

async function fetchProductForDescription(
  db: any,
  cleanId: string
): Promise<{ row: any | null; hasDescriptionCol: boolean; error?: string }> {
  try {
    const info = await db.prepare('PRAGMA table_info(products)').all().catch(() => ({ results: [] }));
    const cols = new Set<string>();
    if (Array.isArray(info?.results)) {
      for (const r of info.results) {
        if (r?.name) cols.add(String(r.name).toLowerCase());
      }
    }

    const selectCols = ['id'];
    for (const candidate of ['title', 'name', 'category', 'description', 'slug']) {
      if (cols.size === 0 || cols.has(candidate)) {
        selectCols.push(candidate);
      }
    }

    const whereClauses = ['id = ?'];
    const bindings: string[] = [cleanId];
    for (const slugCol of ['slug', 'custom_slug', 'customslug']) {
      if (cols.has(slugCol)) {
        whereClauses.push(`${slugCol} = ?`);
        bindings.push(cleanId);
      }
    }

    const sql = `SELECT ${selectCols.join(', ')} FROM products WHERE ${whereClauses.join(' OR ')} LIMIT 1`;
    const stmt = db.prepare(sql);
    const row = await stmt.bind(...bindings).first();

    return {
      row: row || null,
      hasDescriptionCol: cols.size === 0 || cols.has('description'),
    };
  } catch (err: any) {
    return { row: null, hasDescriptionCol: true, error: err?.message || 'Failed to read product from D1' };
  }
}

export const onRequestPost = async (context: { request: Request; env: any }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  const authCheck = await verifyAdminRequestDetailed(request, env);
  if (!authCheck.authorized) {
    return jsonResponse(
      {
        success: false,
        status: authCheck.status,
        code: authCheck.status === 401 ? 'AUTH_SESSION_EXPIRED' : 'ADMIN_FORBIDDEN',
        error:
          authCheck.status === 401
            ? `${authCheck.reason} (sign in with admin Google account or verify admin slug)`
            : 'Unauthorized: Admin access required (sign in with admin Google account or verify admin slug)',
      },
      corsHeaders,
      authCheck.status
    );
  }

  const db = env?.DB;
  if (!db || typeof db.prepare !== 'function') {
    return jsonResponse(
      { success: false, status: 500, error: 'Cloudflare D1 database binding (DB) unavailable' },
      corsHeaders,
      500
    );
  }

  try {
    const body: any = await request.json().catch(() => ({}));
    const mode = typeof body?.mode === 'string' ? body.mode.trim().toLowerCase() : 'all';

    // Mode: 'save' -> strictly persist a generated description for a single product ID
    if (mode === 'save') {
      const cleanId = String(body?.productId || body?.id || '').trim();
      const description = typeof body?.description === 'string' ? body.description.trim() : '';

      if (!cleanId) {
        return jsonResponse({ success: false, status: 400, error: 'Product ID is required' }, corsHeaders, 400);
      }
      if (!description || description.length < 15) {
        return jsonResponse(
          { success: false, status: 400, error: 'Generated description is empty or too short to save' },
          corsHeaders,
          400
        );
      }
      if (containsNonEnglishScript(description)) {
        return jsonResponse(
          {
            success: false,
            status: 422,
            error: 'Rejected non-English description: Georgian or non-Latin characters are not permitted.',
          },
          corsHeaders,
          422
        );
      }

      const lookup = await fetchProductForDescription(db, cleanId);
      if (lookup.error) {
        return jsonResponse(
          { success: false, status: 500, error: `D1 lookup error: ${lookup.error}` },
          corsHeaders,
          500
        );
      }
      if (!lookup.row) {
        return jsonResponse(
          { success: false, status: 404, error: `Product not found in D1: ${cleanId}` },
          corsHeaders,
          404
        );
      }
      if (!lookup.hasDescriptionCol) {
        return jsonResponse(
          { success: false, status: 500, error: 'D1 products table is missing the description column' },
          corsHeaders,
          500
        );
      }

      try {
        // STRICT FIELD-LEVEL SAFETY: UPDATE ONLY the `description` column by `id`
        const updateRes = await db
          .prepare('UPDATE products SET description = ? WHERE id = ?')
          .bind(description, lookup.row.id)
          .run();

        if (updateRes?.meta && typeof updateRes.meta.changes === 'number' && updateRes.meta.changes === 0) {
          return jsonResponse(
            {
              success: false,
              status: 404,
              error: `D1 update matched 0 rows for product ID ${String(lookup.row.id)}`,
            },
            corsHeaders,
            404
          );
        }

        return jsonResponse(
          {
            success: true,
            status: 200,
            productId: String(lookup.row.id),
            description,
          },
          corsHeaders,
          200
        );
      } catch (dbErr: any) {
        return jsonResponse(
          {
            success: false,
            status: 500,
            error: `D1 update failed for ${cleanId}: ${dbErr?.message || String(dbErr)}`,
          },
          corsHeaders,
          500
        );
      }
    }

    const productIds: string[] = Array.isArray(body?.productIds)
      ? body.productIds
      : body?.productId
      ? [String(body.productId)]
      : [];

    if (productIds.length === 0) {
      return jsonResponse({ success: false, status: 400, error: 'No product IDs provided' }, corsHeaders, 400);
    }

    const procEnv: Record<string, string | undefined> | undefined =
      typeof process !== 'undefined' && process?.env
        ? (process.env as Record<string, string | undefined>)
        : undefined;
    const rawKey =
      env?.GEMINI_API_KEY ||
      env?.GOOGLE_API_KEY ||
      env?.VITE_GEMINI_API_KEY ||
      procEnv?.GEMINI_API_KEY ||
      procEnv?.GOOGLE_API_KEY ||
      '';
    const apiKey = typeof rawKey === 'string' && rawKey !== 'MY_GEMINI_API_KEY' ? rawKey.trim() : '';

    if (!apiKey) {
      return jsonResponse(
        {
          success: false,
          status: 500,
          error: 'Gemini API key unavailable on server (GEMINI_API_KEY is not configured in Cloudflare Pages environment)',
        },
        corsHeaders,
        500
      );
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { timeout: 14000, headers: { 'User-Agent': 'aistudio-build' } },
    });

    let successCount = 0;
    const errors: string[] = [];
    const results: Array<{
      productId: string;
      ok: boolean;
      status: number;
      description?: string;
      youtubeTags?: string;
      socialHashtags?: string;
      modelUsed?: string;
      grounded?: boolean;
      error?: string;
      attempts?: string[];
    }> = [];

    for (const id of productIds) {
      const cleanId = String(id || '').trim();
      if (!cleanId) continue;

      const lookup = await fetchProductForDescription(db, cleanId);
      if (lookup.error) {
        const msg = `D1 lookup error for ${cleanId}: ${lookup.error}`;
        errors.push(msg);
        results.push({ productId: cleanId, ok: false, status: 500, error: msg });
        continue;
      }

      if (!lookup.row) {
        const msg = `Product not found in D1: ${cleanId}`;
        errors.push(msg);
        results.push({ productId: cleanId, ok: false, status: 404, error: msg });
        continue;
      }

      const productRow = lookup.row;
      const prodTitle = productRow.title || productRow.name || 'Product';
      const prodCategory = productRow.category || 'general';
      const existingDesc = productRow.description || '';

      const prompt = buildDescriptionAndTagsPrompt(prodTitle, prodCategory, existingDesc);

      const genResult = await generateDescriptionWithFallback(ai, prompt, prodTitle, prodCategory);
      if (!genResult.ok || !genResult.description) {
        const msg = genResult.error || `AI generation failed for product ${cleanId}`;
        errors.push(msg);
        results.push({
          productId: cleanId,
          ok: false,
          status: genResult.status || 502,
          error: msg,
          attempts: genResult.attempts,
        });
        continue;
      }

      if (mode === 'generate') {
        successCount++;
        results.push({
          productId: String(productRow.id),
          ok: true,
          status: 200,
          description: genResult.description,
          youtubeTags: genResult.youtubeTags,
          socialHashtags: genResult.socialHashtags,
          modelUsed: genResult.modelUsed,
          grounded: genResult.grounded,
        });
        continue;
      }

      if (!lookup.hasDescriptionCol) {
        const msg = 'D1 products table is missing the description column';
        errors.push(msg);
        results.push({ productId: cleanId, ok: false, status: 500, error: msg });
        continue;
      }

      // STRICT FIELD-LEVEL SAFETY: UPDATE ONLY the `description` column in Cloudflare D1
      // NEVER touch id, title, slug, price, images, category, stock, or R2.
      try {
        const updateRes = await db
          .prepare('UPDATE products SET description = ? WHERE id = ?')
          .bind(genResult.description, productRow.id)
          .run();

        if (updateRes?.meta && typeof updateRes.meta.changes === 'number' && updateRes.meta.changes === 0) {
          const msg = `D1 update matched 0 rows for product ID ${String(productRow.id)}`;
          errors.push(msg);
          results.push({ productId: cleanId, ok: false, status: 404, error: msg });
          continue;
        }

        successCount++;
        results.push({
          productId: String(productRow.id),
          ok: true,
          status: 200,
          description: genResult.description,
          youtubeTags: genResult.youtubeTags,
          socialHashtags: genResult.socialHashtags,
          modelUsed: genResult.modelUsed,
          grounded: genResult.grounded,
        });
      } catch (dbErr: any) {
        const msg = `D1 update failed for ${cleanId}: ${dbErr?.message || String(dbErr)}`;
        errors.push(msg);
        results.push({
          productId: cleanId,
          ok: false,
          status: 500,
          error: msg,
        });
      }
    }

    const firstFailure = results.find((r) => !r.ok);
    const responseStatus =
      successCount === 0 && results.length === 1 && firstFailure
        ? firstFailure.status
        : 200;

    return jsonResponse(
      {
        success: successCount > 0 && (mode !== 'generate' || errors.length === 0),
        status: responseStatus,
        successCount,
        description: results.length === 1 && results[0].ok ? results[0].description : undefined,
        youtubeTags: results.length === 1 && results[0].ok ? results[0].youtubeTags : undefined,
        socialHashtags: results.length === 1 && results[0].ok ? results[0].socialHashtags : undefined,
        modelUsed: results.length === 1 && results[0].ok ? results[0].modelUsed : undefined,
        grounded: results.length === 1 && results[0].ok ? results[0].grounded : undefined,
        error: firstFailure?.error,
        errors: errors.length > 0 ? errors : undefined,
        attempts: firstFailure?.attempts,
        results,
      },
      corsHeaders,
      responseStatus
    );
  } catch (err: any) {
    const diag = extractDiagnosticError(err);
    return jsonResponse(
      { success: false, status: diag.status, error: diag.message || 'Failed to update descriptions' },
      corsHeaders,
      diag.status
    );
  }
};

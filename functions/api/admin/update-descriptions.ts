import { GoogleGenAI } from '@google/genai';
import { verifyAdminRequest, getOrderCorsHeaders } from '../../_helpers/ordersDb';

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

async function generateDescriptionWithFallback(
  ai: GoogleGenAI,
  prompt: string
): Promise<{
  ok: boolean;
  description?: string;
  modelUsed?: string;
  grounded?: boolean;
  status: number;
  error?: string;
  attempts?: string[];
}> {
  const attempts: Array<{ model: string; useSearch: boolean }> = [
    { model: 'gemini-4-hydrogen', useSearch: true },
    { model: 'gemini-helium', useSearch: true },
    { model: 'gemini-3.5-flash-lite', useSearch: true },
    { model: 'gemini-4-hydrogen', useSearch: false },
    { model: 'gemini-helium', useSearch: false },
    { model: 'gemini-3.5-flash-lite', useSearch: false },
  ];

  const startedAt = Date.now();
  const TOTAL_BUDGET_MS = 22_000;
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

    const maxRetries = 1;
    for (let retry = 0; retry <= maxRetries; retry++) {
      const remForCall = TOTAL_BUDGET_MS - (Date.now() - startedAt);
      if (remForCall < 2000) break;

      try {
        // maxRetries: 0 disables the SDK's hidden 33s internal retry loop so we stay well inside Cloudflare Worker limits
        const interaction: any = await ai.interactions.create(
          {
            model: attempt.model,
            input: prompt,
            ...(attempt.useSearch ? { tools: [{ type: 'google_search' }] } : {}),
            store: false,
          },
          {
            maxRetries: 0,
            timeout: Math.min(11_000, remForCall),
          } as any
        );

        if (interaction?.status === 'failed' || interaction?.error) {
          const diag = extractDiagnosticError(interaction?.error || interaction);
          lastStatus = diag.status || 502;
          lastError = `[${attempt.model}${attempt.useSearch ? '+search' : ''}] ${diag.message}`;
          attemptTrace.push(`${attemptKey} -> HTTP ${lastStatus}: ${diag.message}`);
          break;
        }

        const text = extractInteractionText(interaction);
        if (text.length >= 15) {
          return {
            ok: true,
            description: text,
            modelUsed: attempt.model,
            grounded: attempt.useSearch,
            status: 200,
            attempts: attemptTrace,
          };
        }

        lastStatus = 502;
        lastError = `[${attempt.model}${attempt.useSearch ? '+search' : ''}] Model returned empty or too-short output.`;
        attemptTrace.push(`${attemptKey} -> HTTP 502: empty output`);
        break;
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
          break;
        }

        // Non-retryable tool/model 400/404 -> immediately fall back
        if (diag.status === 400 || diag.status === 404) {
          exhaustedKeys.add(attemptKey);
          break;
        }

        const remAfterErr = TOTAL_BUDGET_MS - (Date.now() - startedAt);
        if (isTransientStatus(diag.status) && retry < maxRetries && remAfterErr > 5000) {
          const delayMs = 600 + Math.floor(Math.random() * 250);
          await sleep(delayMs);
          continue;
        }
        break;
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

  const isAdmin = await verifyAdminRequest(request, env);
  if (!isAdmin) {
    return jsonResponse(
      {
        success: false,
        status: 403,
        error: 'Unauthorized: Admin access required (sign in with admin Google account or verify admin slug)',
      },
      corsHeaders,
      403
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

    const procEnv = typeof process !== 'undefined' ? process.env : undefined;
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
      httpOptions: { timeout: 12000, headers: { 'User-Agent': 'aistudio-build' } },
    });

    let successCount = 0;
    const errors: string[] = [];
    const results: Array<{
      productId: string;
      ok: boolean;
      status: number;
      description?: string;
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

      const prompt = `You are an expert e-commerce copywriter. Analyze the product title and category, and use web search grounding (Google Search) when available to verify specifications, materials, dimensions, compatibility, and real-world features for this exact item.
Product Title: ${prodTitle}
Category: ${prodCategory}
Existing Description: ${existingDesc}

Strict Instructions:
1. Write an individualized, natural, brand-grade product description tailored strictly to this specific item.
2. Clean, persuasive, human-sounding like leading global e-commerce brands (zero generic template filler, zero exaggerated or unverified claims, zero keyword-stuffed title dumps).
3. Do NOT include any introductory or concluding conversational filler. Return only the polished product description paragraphs.`;

      const genResult = await generateDescriptionWithFallback(ai, prompt);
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

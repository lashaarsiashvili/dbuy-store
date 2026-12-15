import { GoogleGenAI } from '@google/genai';
import { verifyAdminRequest, getOrderCorsHeaders } from '../../_helpers/ordersDb';

export const onRequestOptions = async (context: { request: Request }) => {
  const corsHeaders = getOrderCorsHeaders(context.request);
  return new Response(null, { status: 204, headers: corsHeaders });
};

export const onRequestPost = async (context: { request: Request; env: any }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  const isAdmin = await verifyAdminRequest(request, env);
  if (!isAdmin) {
    return new Response(JSON.stringify({ success: false, error: 'Unauthorized: Admin access required' }), {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  const db = env?.DB;
  if (!db || typeof db.prepare !== 'function') {
    return new Response(JSON.stringify({ success: false, error: 'Cloudflare D1 database unavailable' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const productIds: string[] = Array.isArray(body?.productIds) ? body.productIds : [];

    if (productIds.length === 0) {
      return new Response(JSON.stringify({ success: false, error: 'No product IDs provided' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }

    const apiKey = env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return new Response(JSON.stringify({ success: false, error: 'Gemini API key unavailable' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    let successCount = 0;
    const errors: string[] = [];

    for (const id of productIds) {
      const cleanId = String(id || '').trim();
      if (!cleanId) continue;

      // 1. Fetch current product record from D1 (to get title, category, images)
      const productRow: any = await db
        .prepare('SELECT id, title, name, category, description, image, images FROM products WHERE id = ? OR slug = ?')
        .bind(cleanId, cleanId)
        .first()
        .catch(() => null);

      if (!productRow) {
        errors.push(`Product not found: ${cleanId}`);
        continue;
      }

      const prodTitle = productRow.title || productRow.name || 'Product';
      const prodCategory = productRow.category || 'general';
      const existingDesc = productRow.description || '';

      // 2. Query Gemini AI with Google Search Grounding for verified specs & description
      let generatedDescription = '';
      try {
        const prompt = `You are an expert e-commerce copywriter. Analyze the product title and category, and use web search grounding (Google Search) to look up verified specifications, materials, dimensions, compatibility, and real-world features for this exact item.
Product Title: ${prodTitle}
Category: ${prodCategory}
Existing Description: ${existingDesc}

Strict Instructions:
1. Write an individualized, natural, brand-grade product description tailored strictly to this specific item.
2. Clean, persuasive, human-sounding like leading global e-commerce brands (zero generic template filler, zero exaggerated or unverified claims, zero keyword-stuffed title dumps).
3. Do NOT include any introductory or concluding conversational filler. Return only the polished product description paragraphs.`;

        const interaction = await ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input: prompt,
          tools: [{ type: 'google_search' }],
          store: false,
        });

        generatedDescription = (interaction.output_text || '').trim();
      } catch (aiErr: any) {
        console.warn(`[AI-DESC-GEN] Gemini AI error for product ${cleanId}:`, aiErr?.message || aiErr);
      }

      if (!generatedDescription || generatedDescription.length < 15) {
        errors.push(`AI generation failed for product ${cleanId}`);
        continue;
      }

      // 3. STRICT FIELD-LEVEL SAFETY: UPDATE ONLY the `description` field in Cloudflare D1
      // NEVER touch id, title, slug, price, images, category, stock, or R2.
      try {
        await db
          .prepare('UPDATE products SET description = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
          .bind(generatedDescription, productRow.id)
          .run();

        successCount++;
      } catch (dbErr: any) {
        errors.push(`Database update failed for ${cleanId}: ${dbErr?.message || dbErr}`);
      }
    }

    return new Response(
      JSON.stringify({
        success: successCount > 0,
        successCount,
        errors: errors.length > 0 ? errors : undefined,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      }
    );
  } catch (err: any) {
    return new Response(JSON.stringify({ success: false, error: err?.message || 'Failed to update descriptions' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
};

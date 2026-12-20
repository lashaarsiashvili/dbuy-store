import { verifyAdminRequestDetailed, getOrderCorsHeaders } from '../_helpers/ordersDb';

export interface EventContext<Env = any> {
  request: Request;
  env: Env;
  params?: Record<string, string>;
  data?: Record<string, any>;
}

export type PagesFunction<Env = any> = (context: EventContext<Env>) => Promise<Response> | Response;

function jsonResponse(data: any, status = 200, corsHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders,
    },
  });
}

export const onRequest: PagesFunction<any> = async (context) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== 'GET' && request.method !== 'POST') {
    return jsonResponse({ success: false, error: 'Method Not Allowed' }, 405, corsHeaders);
  }

  const auth = await verifyAdminRequestDetailed(request, env);
  if (!auth.authorized) {
    return jsonResponse(
      { success: false, error: auth.reason || 'Unauthorized: Admin access required' },
      auth.status,
      corsHeaders
    );
  }

  if (!env || !env.DB || typeof env.DB.prepare !== 'function') {
    return jsonResponse({
      success: false,
      error: 'Cloudflare D1 database connection unavailable',
    }, 500, corsHeaders);
  }

  try {
    // 1. Count products currently affected before cleaning
    const checkRes = await env.DB.prepare(`
      SELECT id, title, name FROM products 
      WHERE title LIKE '%Alibaba.com%' OR name LIKE '%Alibaba.com%';
    `).all().catch(() => ({ results: [] }));

    const affectedRows = Array.isArray(checkRes?.results) ? checkRes.results : [];

    // GET is strictly read-only — never mutate D1 on GET
    if (request.method === 'GET') {
      return jsonResponse({
        success: true,
        readOnly: true,
        affectedCount: affectedRows.length,
        affectedProductIds: affectedRows.map((r: any) => r.id),
      }, 200, corsHeaders);
    }

    // 2. POST only: Execute safe, targeted SQL update using TRIM(REPLACE(...)) ONLY on affected products
    const updateResult = await env.DB.prepare(`
      UPDATE products
      SET 
        title = TRIM(
          REPLACE(
            REPLACE(
              REPLACE(
                REPLACE(
                  REPLACE(title, ' - Buy Product on Alibaba.com (Copy)', ''),
                  ' - Buy Product on Alibaba.com', ''
                ),
                ' - Buy product on Alibaba.com', ''
              ),
              'Buy Product on Alibaba.com', ''
            ),
            'Buy product on Alibaba.com', ''
          ),
          ' -|–—	'
        ),
        name = CASE 
          WHEN name LIKE '%Alibaba.com%' THEN 
            TRIM(
              REPLACE(
                REPLACE(
                  REPLACE(
                    REPLACE(
                      REPLACE(name, ' - Buy Product on Alibaba.com (Copy)', ''),
                      ' - Buy Product on Alibaba.com', ''
                    ),
                    ' - Buy product on Alibaba.com', ''
                  ),
                  'Buy Product on Alibaba.com', ''
                ),
                'Buy product on Alibaba.com', ''
              ),
              ' -|–—	'
            )
          ELSE name 
        END
      WHERE title LIKE '%Alibaba.com%' OR name LIKE '%Alibaba.com%';
    `).run();

    return jsonResponse({
      success: true,
      message: 'Cloudflare D1 product titles cleaned successfully',
      previouslyAffectedCount: affectedRows.length,
      affectedProductIds: affectedRows.map((r: any) => r.id),
      meta: updateResult?.meta || null,
    }, 200, corsHeaders);
  } catch (err: any) {
    return jsonResponse({
      success: false,
      error: 'Error executing D1 title cleanup',
    }, 500, corsHeaders);
  }
};

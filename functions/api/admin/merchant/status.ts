// Cloudflare Pages Function: GET /api/admin/merchant/status
// Returns non-secret Google Merchant API configuration status and per-product sync state map.
// Protected by server-side admin verification.

import {
  verifyAdminRequestDetailed,
  getOrderCorsHeaders,
} from '../../../_helpers/ordersDb';
import {
  getMerchantConfig,
  loadMerchantSyncStateMapFromD1,
} from '../../../_helpers/googleMerchant';

function jsonResponse(
  data: any,
  corsHeaders: Record<string, string>,
  status = 200
) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
  });
}

export const onRequestOptions = async (context: { request: Request }) => {
  return new Response(null, {
    status: 204,
    headers: getOrderCorsHeaders(context.request),
  });
};

export const onRequestGet = async (context: { request: Request; env: any }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  const adminAuth = await verifyAdminRequestDetailed(request, env).catch(() => ({
    authorized: false,
  }));
  if (!adminAuth?.authorized) {
    return jsonResponse(
      {
        success: false,
        code: 'UNAUTHORIZED',
        error: 'Access Denied: Administrative authority required.',
      },
      corsHeaders,
      403
    );
  }

  const config = getMerchantConfig(env);
  const states = await loadMerchantSyncStateMapFromD1(env?.DB);

  return jsonResponse(
    {
      success: true,
      configured: config.configured,
      authMode: config.authMode,
      accountIdConfigured: Boolean(config.accountId),
      dataSourceConfigured: Boolean(config.dataSource),
      missingEnvVars: config.missingEnvVars,
      states,
    },
    corsHeaders,
    200
  );
};

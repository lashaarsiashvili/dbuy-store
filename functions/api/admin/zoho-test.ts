// Cloudflare Pages Function: /api/admin/zoho-test
// Admin-only native Zoho Mail SMTP status check (GET) and live connection test (POST).
// Strictly reads SMTP credentials from Cloudflare environment variables (never hardcoded).
// Always returns strict JSON responses with credentials-aware CORS headers (never empty body or 405).

import { getOrderCorsHeaders, verifyAdminRequestDetailed } from '../../_helpers/ordersDb';
import {
  classifySmtpError,
  escapeHtml,
  inspectZohoSmtpConfig,
  sendZohoTransactionalEmail,
  ZohoSmtpEnv,
} from '../../_helpers/zohoMailer';

interface Env extends ZohoSmtpEnv {
  DB?: unknown;
  ADMIN_SECRET_SLUG?: string;
  ADMIN_EMAIL?: string;
  ADMIN_EMAILS?: string;
  SUPPORT_EMAIL?: string;
}

const EMAIL_REGEX = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function jsonResponse(
  payload: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0',
    },
  });
}

function authErrorPayload(status: 401 | 403, reason: string) {
  return {
    success: false,
    status,
    code: status === 403 ? 'ADMIN_FORBIDDEN' : 'ADMIN_UNAUTHORIZED',
    error: reason || (status === 403 ? 'Admin privileges required.' : 'Admin session required.'),
    hint:
      status === 403
        ? 'Sign in with an authorized admin account (e.g. lashaarsiashvili@gmail.com) from an allowed origin.'
        : 'Your admin session is missing or expired. Refresh the page and sign in again with your admin Google account.',
    runtime: 'cloudflare-pages-functions',
  };
}

export const onRequestOptions = async (context: { request: Request }) => {
  return new Response(null, {
    status: 204,
    headers: getOrderCorsHeaders(context.request),
  });
};

export const onRequestGet = async (context: { request: Request; env: Env }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  try {
    const auth = await verifyAdminRequestDetailed(request, env);
    if (!auth.authorized) {
      const status = auth.status === 403 ? 403 : 401;
      return jsonResponse(authErrorPayload(status, auth.reason), status, corsHeaders);
    }

    const config = inspectZohoSmtpConfig(env);
    const defaultRecipient = String(
      auth.adminEmail || env?.ADMIN_EMAIL || env?.SUPPORT_EMAIL || config.user || ''
    ).trim();

    return jsonResponse(
      {
        success: true,
        status: 200,
        configured: config.configured,
        host: config.host,
        port: config.port,
        user: config.user,
        fromName: config.fromName,
        hasUser: config.hasUser,
        hasPass: config.hasPass,
        missing: config.missing,
        sourceKeys: config.sourceKeys,
        defaultRecipient,
        runtime: 'cloudflare-pages-functions',
      },
      200,
      corsHeaders
    );
  } catch (err: any) {
    return jsonResponse(
      {
        success: false,
        status: 500,
        code: 'STATUS_CHECK_ERROR',
        error: err?.message || 'Failed to inspect Zoho SMTP configuration.',
        runtime: 'cloudflare-pages-functions',
      },
      500,
      corsHeaders
    );
  }
};

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);
  const startedAt = Date.now();

  try {
    const auth = await verifyAdminRequestDetailed(request, env);
    if (!auth.authorized) {
      const status = auth.status === 403 ? 403 : 401;
      return jsonResponse(authErrorPayload(status, auth.reason), status, corsHeaders);
    }

    // Safely parse optional JSON payload without throwing on empty/non-JSON body
    const rawBody = await request.text().catch(() => '');
    let body: Record<string, unknown> = {};
    if (rawBody.trim()) {
      try {
        const parsed = JSON.parse(rawBody);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          body = parsed as Record<string, unknown>;
        }
      } catch {
        return jsonResponse(
          {
            success: false,
            status: 400,
            code: 'INVALID_JSON',
            error: 'Request body must be valid JSON or empty.',
            runtime: 'cloudflare-pages-functions',
          },
          400,
          corsHeaders
        );
      }
    }

    const config = inspectZohoSmtpConfig(env);
    if (!config.configured) {
      return jsonResponse(
        {
          success: false,
          status: 503,
          code: 'MISSING_SMTP_ENV',
          error: `Zoho SMTP environment variables are missing on Cloudflare Pages: ${config.missing.join(', ')}.`,
          missing: config.missing,
          host: config.host,
          port: config.port,
          hasUser: config.hasUser,
          hasPass: config.hasPass,
          sourceKeys: config.sourceKeys,
          hint: 'Open Cloudflare Pages → Settings → Environment variables, add ZOHO_SMTP_USER and ZOHO_SMTP_PASS (or ZOHO_EMAIL / ZOHO_PASSWORD) as encrypted secrets, then redeploy.',
          runtime: 'cloudflare-pages-functions',
        },
        503,
        corsHeaders
      );
    }

    const requestedTo = String(body.to ?? body.recipient ?? '').trim();
    let recipients: string[] = [];

    if (requestedTo) {
      if (!EMAIL_REGEX.test(requestedTo)) {
        return jsonResponse(
          {
            success: false,
            status: 400,
            code: 'INVALID_RECIPIENT',
            error: 'The provided test recipient email address is invalid.',
            runtime: 'cloudflare-pages-functions',
          },
          400,
          corsHeaders
        );
      }
      recipients = [requestedTo];
    } else {
      const adminTarget = String(auth.adminEmail || env?.ADMIN_EMAIL || '').trim();
      const supportTarget = String(env?.SUPPORT_EMAIL || '').trim();
      recipients = Array.from(
        new Set(
          [config.user, adminTarget, supportTarget]
            .map((addr) => addr.trim())
            .filter((addr) => EMAIL_REGEX.test(addr))
        )
      );
    }

    if (recipients.length === 0) {
      return jsonResponse(
        {
          success: false,
          status: 400,
          code: 'NO_VALID_RECIPIENT',
          error: 'No valid test recipient email address could be determined.',
          runtime: 'cloudflare-pages-functions',
        },
        400,
        corsHeaders
      );
    }

    const testedAt = new Date().toISOString();
    const safeHost = escapeHtml(config.host);
    const safePort = escapeHtml(String(config.port));
    const safeUser = escapeHtml(config.user);
    const safeAdmin = escapeHtml(auth.adminEmail || 'Verified Admin');
    const safeRecipients = escapeHtml(recipients.join(', '));
    const safeTime = escapeHtml(testedAt);

    const html = `<!DOCTYPE html>
<html>
  <head><meta charset="utf-8"><title>DBUY Zoho Mail Test</title></head>
  <body style="margin:0;padding:24px;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
      <tr>
        <td style="background:#0f172a;padding:22px 28px;color:#ffffff;">
          <strong style="font-size:18px;letter-spacing:-0.4px;">DBUY<span style="color:#3b82f6;">.</span> STORE</strong>
          <span style="float:right;font-size:11px;font-weight:700;color:#6ee7b7;text-transform:uppercase;padding-top:4px;">SMTP Test Passed</span>
        </td>
      </tr>
      <tr>
        <td style="padding:28px;color:#1e293b;font-size:13px;line-height:1.6;">
          <h1 style="margin:0 0 10px 0;font-size:17px;color:#0f172a;">Zoho Mail Connection Verified</h1>
          <p style="margin:0 0 18px 0;color:#475569;">
            This diagnostic message was dispatched natively by the <strong>Cloudflare Pages Function</strong>
            (<code>/api/admin/zoho-test</code>) without relying on <code>server.cjs</code>.
          </p>
          <table width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;font-size:12px;">
            <tr><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:600;width:36%;">SMTP Host</td><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-family:monospace;">${safeHost}:${safePort}</td></tr>
            <tr><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:600;">Sender</td><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-family:monospace;">${safeUser}</td></tr>
            <tr><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:600;">Recipient(s)</td><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-family:monospace;">${safeRecipients}</td></tr>
            <tr><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:600;">Triggered By</td><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;">${safeAdmin}</td></tr>
            <tr><td style="padding:9px 14px;color:#64748b;font-weight:600;">Timestamp (UTC)</td><td style="padding:9px 14px;font-family:monospace;">${safeTime}</td></tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

    const text = [
      'DBUY Store — Zoho Mail Connection Verified',
      'Dispatched natively via Cloudflare Pages Functions (/api/admin/zoho-test).',
      `SMTP Host: ${config.host}:${config.port}`,
      `Sender: ${config.user}`,
      `Recipient(s): ${recipients.join(', ')}`,
      `Triggered By: ${auth.adminEmail || 'Verified Admin'}`,
      `Timestamp (UTC): ${testedAt}`,
    ].join('\n');

    const result = await sendZohoTransactionalEmail(env, {
      to: recipients,
      fromName: 'DBUY System Test',
      subject: '[DBUY Test] Zoho Mail SMTP Connected (Cloudflare Pages)',
      html,
      text,
    });

    const durationMs = Date.now() - startedAt;

    return jsonResponse(
      {
        success: true,
        status: 200,
        message: `Zoho Mail SMTP verified via ${result.method} and test email dispatched to ${result.to.join(', ')}.`,
        method: result.method,
        host: result.host,
        port: result.port,
        from: result.from,
        to: result.to,
        durationMs,
        testedAt,
        adminEmail: auth.adminEmail || '',
        sourceKeys: config.sourceKeys,
        runtime: 'cloudflare-pages-functions',
      },
      200,
      corsHeaders
    );
  } catch (err: any) {
    const durationMs = Date.now() - startedAt;
    const config = inspectZohoSmtpConfig(env);
    const classified = classifySmtpError(err);

    return jsonResponse(
      {
        success: false,
        status: classified.status,
        code: classified.code,
        error: classified.detail,
        hint: classified.hint,
        host: config.host,
        port: config.port,
        from: config.user,
        durationMs,
        sourceKeys: config.sourceKeys,
        runtime: 'cloudflare-pages-functions',
      },
      classified.status,
      corsHeaders
    );
  }
};

export const onRequest = async (context: { request: Request; env: Env }) => {
  const method = context.request.method.toUpperCase();
  if (method === 'OPTIONS') return onRequestOptions(context);
  if (method === 'GET') return onRequestGet(context);
  if (method === 'POST') return onRequestPost(context);

  return jsonResponse(
    {
      success: false,
      status: 400,
      code: 'METHOD_NOT_SUPPORTED',
      error: `Method ${method} is not supported. Use GET for status or POST to send a live Zoho Mail connection test.`,
      runtime: 'cloudflare-pages-functions',
    },
    400,
    getOrderCorsHeaders(context.request)
  );
};

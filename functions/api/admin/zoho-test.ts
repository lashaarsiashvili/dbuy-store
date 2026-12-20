// Cloudflare Pages Function: /api/admin/zoho-test
// Admin-only transactional email diagnostic endpoint (Brevo HTTP API primary + safe TCP SMTP probe/fallback).
// ALWAYS returns valid JSON with Content-Type: application/json and structured { ok, error, code, details }.
// Strictly reads secrets from Cloudflare environment variables (never hardcoded).

import { getOrderCorsHeaders, verifyAdminRequestDetailed } from '../../_helpers/ordersDb';
import {
  classifySmtpError,
  DEFAULT_SENDER_EMAIL,
  escapeHtml,
  inspectZohoSmtpConfig,
  probeTcpSmtpSupport,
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
const RUNTIME_NAME = 'cloudflare-pages-functions';

function safeCorsHeaders(request?: Request): Record<string, string> {
  try {
    if (request) return getOrderCorsHeaders(request);
  } catch {
    // Fallback CORS header set if request inspection fails
  }
  return {
    'Access-Control-Allow-Origin': 'https://www.dbuystore.com',
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Slug, X-Admin-Key, X-Requested-With',
    Vary: 'Origin',
  };
}

function jsonResponse(
  options: {
    ok: boolean;
    status: number;
    error: string | null;
    code: string | null;
    details?: Record<string, unknown>;
    extra?: Record<string, unknown>;
  },
  corsHeaders: Record<string, string>
): Response {
  const payload = {
    ok: options.ok,
    error: options.error,
    code: options.code,
    details: options.details ?? {},
    success: options.ok,
    status: options.status,
    runtime: RUNTIME_NAME,
    ...(options.extra ?? {}),
  };

  let body: string;
  try {
    body = JSON.stringify(payload);
  } catch (serializeErr: any) {
    body = JSON.stringify({
      ok: false,
      error: serializeErr?.message || 'Failed to serialize JSON response.',
      code: 'JSON_SERIALIZE_ERROR',
      details: { runtime: RUNTIME_NAME },
      success: false,
      status: 500,
    });
  }

  return new Response(body, {
    status: options.status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function authErrorResponse(
  status: 401 | 403,
  reason: string,
  corsHeaders: Record<string, string>
): Response {
  const code = status === 403 ? 'ADMIN_FORBIDDEN' : 'ADMIN_UNAUTHORIZED';
  const error =
    reason || (status === 403 ? 'Admin privileges required.' : 'Admin session required.');
  const hint =
    status === 403
      ? 'Sign in with an authorized admin account (e.g. lashaarsiashvili@gmail.com) from an allowed origin.'
      : 'Your admin session is missing or expired. Refresh the page and sign in again with your admin Google account.';

  return jsonResponse(
    {
      ok: false,
      status,
      error,
      code,
      details: { hint, runtime: RUNTIME_NAME },
      extra: { hint },
    },
    corsHeaders
  );
}

export const onRequestOptions = async (context: { request: Request }) => {
  try {
    return new Response(null, {
      status: 204,
      headers: safeCorsHeaders(context?.request),
    });
  } catch {
    return jsonResponse(
      {
        ok: true,
        status: 200,
        error: null,
        code: null,
        details: { preflight: true },
      },
      safeCorsHeaders()
    );
  }
};

export const onRequestGet = async (context: { request: Request; env: Env }) => {
  const request = context?.request;
  const env = context?.env;
  const corsHeaders = safeCorsHeaders(request);

  try {
    const auth = await verifyAdminRequestDetailed(request, env);
    if (!auth.authorized) {
      const status = auth.status === 403 ? 403 : 401;
      return authErrorResponse(status, auth.reason, corsHeaders);
    }

    const config = inspectZohoSmtpConfig(env);
    const defaultRecipient = String(
      auth.adminEmail || env?.ADMIN_EMAIL || env?.SUPPORT_EMAIL || config.senderEmail || DEFAULT_SENDER_EMAIL
    ).trim();

    let runProbe = false;
    try {
      const url = new URL(request.url);
      runProbe = url.searchParams.get('probe') === '1' || url.searchParams.get('probe') === 'true';
    } catch {
      runProbe = false;
    }

    const tcpProbe = runProbe
      ? await probeTcpSmtpSupport(
          (env?.ZOHO_SMTP_HOST || env?.SMTP_HOST || 'smtp.zoho.eu').trim(),
          Number(env?.ZOHO_SMTP_PORT || env?.SMTP_PORT || 465),
          4500
        )
      : null;

    const details: Record<string, unknown> = {
      provider: config.provider,
      configured: config.configured,
      senderEmail: config.senderEmail,
      brevo: {
        configured: config.brevoConfigured,
        hasApiKey: config.hasBrevoKey,
        endpoint: 'https://api.brevo.com/v3/smtp/email',
        senderEmail: config.senderEmail,
      },
      smtp: {
        configured: config.smtpConfigured,
        host: String(env?.ZOHO_SMTP_HOST || env?.SMTP_HOST || 'smtp.zoho.eu').trim(),
        port: Number(env?.ZOHO_SMTP_PORT || env?.SMTP_PORT || 465) || 465,
        hasUser: config.hasUser,
        hasPass: config.hasPass,
      },
      missing: config.missing,
      sourceKeys: config.sourceKeys,
      defaultRecipient,
      tcpProbe,
      runtime: RUNTIME_NAME,
    };

    return jsonResponse(
      {
        ok: true,
        status: 200,
        error: null,
        code: null,
        details,
        extra: {
          configured: config.configured,
          provider: config.provider,
          brevoConfigured: config.brevoConfigured,
          hasBrevoKey: config.hasBrevoKey,
          smtpConfigured: config.smtpConfigured,
          host: config.host,
          port: config.port,
          user: config.senderEmail,
          fromName: config.fromName,
          hasUser: config.hasUser,
          hasPass: config.brevoConfigured ? true : config.hasPass,
          missing: config.missing,
          sourceKeys: config.sourceKeys,
          defaultRecipient,
          tcpProbe,
        },
      },
      corsHeaders
    );
  } catch (err: any) {
    const classified = classifySmtpError(err);
    return jsonResponse(
      {
        ok: false,
        status: 500,
        error: classified.detail || 'Failed to inspect email configuration.',
        code: 'STATUS_CHECK_ERROR',
        details: { hint: classified.hint, runtime: RUNTIME_NAME },
        extra: { hint: classified.hint },
      },
      corsHeaders
    );
  }
};

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  const request = context?.request;
  const env = context?.env;
  const corsHeaders = safeCorsHeaders(request);
  const startedAt = Date.now();

  try {
    const auth = await verifyAdminRequestDetailed(request, env);
    if (!auth.authorized) {
      const status = auth.status === 403 ? 403 : 401;
      return authErrorResponse(status, auth.reason, corsHeaders);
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
            ok: false,
            status: 400,
            error: 'Request body must be valid JSON or empty.',
            code: 'INVALID_JSON',
            details: { runtime: RUNTIME_NAME },
          },
          corsHeaders
        );
      }
    }

    const modeRaw = String(body.mode ?? body.transport ?? 'auto').trim().toLowerCase();
    const mode: 'auto' | 'brevo' | 'smtp' | 'probe' =
      modeRaw === 'brevo' || modeRaw === 'smtp' || modeRaw === 'probe' ? modeRaw : 'auto';

    // Optional live TCP SMTP capability probe without attempting auth/delivery
    if (mode === 'probe') {
      const probeHost = String(env?.ZOHO_SMTP_HOST || env?.SMTP_HOST || 'smtp.zoho.eu').trim();
      const probePort = Number(env?.ZOHO_SMTP_PORT || env?.SMTP_PORT || 465) || 465;
      const probe = await probeTcpSmtpSupport(probeHost, probePort, 4500);
      return jsonResponse(
        {
          ok: probe.reachable,
          status: probe.reachable ? 200 : 502,
          error: probe.error,
          code: probe.code,
          details: { probe, runtime: RUNTIME_NAME },
          extra: {
            host: probe.host,
            port: probe.port,
            durationMs: probe.durationMs,
            method: 'TCPProbe',
            hint: probe.reachable
              ? 'Direct TCP SMTP greeting succeeded.'
              : 'Direct TCP SMTP (smtp.zoho.eu:465) is unavailable or blocked from this runtime. Set BREVO_API_KEY in Cloudflare Pages Environment Variables to use Brevo HTTP API with support@dbuystore.com.',
          },
        },
        corsHeaders
      );
    }

    const config = inspectZohoSmtpConfig(env);
    const missingBrevo = mode === 'brevo' && !config.brevoConfigured;
    const missingSmtp = mode === 'smtp' && !config.smtpConfigured;
    const missingAll = mode === 'auto' && !config.configured;

    if (missingAll || missingBrevo || missingSmtp) {
      const missingList = missingBrevo
        ? ['BREVO_API_KEY']
        : missingSmtp
        ? ['ZOHO_SMTP_USER', 'ZOHO_SMTP_PASS']
        : config.missing;
      const errorMsg = missingBrevo
        ? 'BREVO_API_KEY is missing on Cloudflare Pages.'
        : missingSmtp
        ? 'ZOHO_SMTP_USER and ZOHO_SMTP_PASS are missing on Cloudflare Pages.'
        : `Email provider environment variables are missing on Cloudflare Pages: ${missingList.join(', ')}.`;
      const hint =
        'Open Cloudflare Pages → Settings → Environment variables, add BREVO_API_KEY (recommended HTTP mail API with support@dbuystore.com verified in Brevo) as an encrypted secret, then redeploy.';

      return jsonResponse(
        {
          ok: false,
          status: 503,
          error: errorMsg,
          code: missingBrevo ? 'MISSING_BREVO_API_KEY' : 'MISSING_SMTP_ENV',
          details: {
            missing: missingList,
            provider: config.provider,
            senderEmail: config.senderEmail,
            host: config.host,
            port: config.port,
            hasBrevoKey: config.hasBrevoKey,
            hasUser: config.hasUser,
            hasPass: config.hasPass,
            sourceKeys: config.sourceKeys,
            hint,
            runtime: RUNTIME_NAME,
          },
          extra: {
            missing: missingList,
            provider: config.provider,
            host: config.host,
            port: config.port,
            from: config.senderEmail,
            hasBrevoKey: config.hasBrevoKey,
            hasUser: config.hasUser,
            hasPass: config.hasPass,
            sourceKeys: config.sourceKeys,
            hint,
          },
        },
        corsHeaders
      );
    }

    const requestedTo = String(body.to ?? body.recipient ?? '').trim();
    let recipients: string[] = [];

    if (requestedTo) {
      if (!EMAIL_REGEX.test(requestedTo)) {
        return jsonResponse(
          {
            ok: false,
            status: 400,
            error: 'The provided test recipient email address is invalid.',
            code: 'INVALID_RECIPIENT',
            details: { runtime: RUNTIME_NAME },
          },
          corsHeaders
        );
      }
      recipients = [requestedTo];
    } else {
      const adminTarget = String(auth.adminEmail || env?.ADMIN_EMAIL || '').trim();
      const supportTarget = String(env?.SUPPORT_EMAIL || '').trim();
      recipients = Array.from(
        new Set(
          [adminTarget, supportTarget, config.senderEmail]
            .map((addr) => addr.trim())
            .filter((addr) => EMAIL_REGEX.test(addr))
        )
      );
    }

    if (recipients.length === 0) {
      return jsonResponse(
        {
          ok: false,
          status: 400,
          error: 'No valid test recipient email address could be determined.',
          code: 'NO_VALID_RECIPIENT',
          details: { runtime: RUNTIME_NAME },
        },
        corsHeaders
      );
    }

    const testedAt = new Date().toISOString();
    const activeLabel = config.brevoConfigured && mode !== 'smtp' ? 'Brevo HTTP API' : 'Zoho Mail SMTP';
    const safeHost = escapeHtml(config.host);
    const safePort = escapeHtml(String(config.port));
    const safeSender = escapeHtml(config.senderEmail);
    const safeAdmin = escapeHtml(auth.adminEmail || 'Verified Admin');
    const safeRecipients = escapeHtml(recipients.join(', '));
    const safeTime = escapeHtml(testedAt);
    const safeLabel = escapeHtml(activeLabel);

    const html = `<!DOCTYPE html>
<html>
  <head><meta charset="utf-8"><title>DBUY Store Mail Test</title></head>
  <body style="margin:0;padding:24px;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
      <tr>
        <td style="background:#0f172a;padding:22px 28px;color:#ffffff;">
          <strong style="font-size:18px;letter-spacing:-0.4px;">DBUY<span style="color:#3b82f6;">.</span> STORE</strong>
          <span style="float:right;font-size:11px;font-weight:700;color:#6ee7b7;text-transform:uppercase;padding-top:4px;">Mail Test Passed</span>
        </td>
      </tr>
      <tr>
        <td style="padding:28px;color:#1e293b;font-size:13px;line-height:1.6;">
          <h1 style="margin:0 0 10px 0;font-size:17px;color:#0f172a;">${safeLabel} Connection Verified</h1>
          <p style="margin:0 0 18px 0;color:#475569;">
            This diagnostic message was dispatched natively by the <strong>Cloudflare Pages Function</strong>
            (<code>/api/admin/zoho-test</code>) without relying on <code>server.cjs</code>.
          </p>
          <table width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;font-size:12px;">
            <tr><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:600;width:36%;">Transport</td><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-family:monospace;">${safeLabel} (${safeHost}:${safePort})</td></tr>
            <tr><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;color:#64748b;font-weight:600;">Sender</td><td style="padding:9px 14px;border-bottom:1px solid #e2e8f0;font-family:monospace;">${safeSender}</td></tr>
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
      `DBUY Store — ${activeLabel} Connection Verified`,
      'Dispatched natively via Cloudflare Pages Functions (/api/admin/zoho-test).',
      `Transport: ${activeLabel} (${config.host}:${config.port})`,
      `Sender: ${config.senderEmail}`,
      `Recipient(s): ${recipients.join(', ')}`,
      `Triggered By: ${auth.adminEmail || 'Verified Admin'}`,
      `Timestamp (UTC): ${testedAt}`,
    ].join('\n');

    const result = await sendZohoTransactionalEmail(env, {
      to: recipients,
      fromEmail: config.senderEmail,
      fromName: 'DBUY System Test',
      subject: `[DBUY Test] ${activeLabel} Connected (Cloudflare Pages)`,
      html,
      text,
      preferredTransport: mode === 'brevo' ? 'brevo' : mode === 'smtp' ? 'smtp' : 'auto',
    });

    const durationMs = Date.now() - startedAt;
    const message = `Email verified via ${result.method} and test message dispatched from ${result.from} to ${result.to.join(', ')}.`;

    return jsonResponse(
      {
        ok: true,
        status: 200,
        error: null,
        code: null,
        details: {
          provider: result.provider,
          method: result.method,
          host: result.host,
          port: result.port,
          from: result.from,
          to: result.to,
          messageId: result.messageId || null,
          durationMs,
          testedAt,
          adminEmail: auth.adminEmail || '',
          sourceKeys: config.sourceKeys,
          runtime: RUNTIME_NAME,
        },
        extra: {
          message,
          provider: result.provider,
          method: result.method,
          host: result.host,
          port: result.port,
          from: result.from,
          to: result.to,
          messageId: result.messageId || null,
          durationMs,
          testedAt,
          adminEmail: auth.adminEmail || '',
          sourceKeys: config.sourceKeys,
        },
      },
      corsHeaders
    );
  } catch (err: any) {
    const durationMs = Date.now() - startedAt;
    let config = null;
    try {
      config = inspectZohoSmtpConfig(env);
    } catch {
      config = null;
    }

    const classified = classifySmtpError(err);
    return jsonResponse(
      {
        ok: false,
        status: classified.status,
        error: classified.detail,
        code: classified.code,
        details: {
          hint: classified.hint,
          provider: config?.provider ?? 'unknown',
          host: config?.host ?? 'smtp.zoho.eu',
          port: config?.port ?? 465,
          from: config?.senderEmail ?? DEFAULT_SENDER_EMAIL,
          durationMs,
          sourceKeys: config?.sourceKeys ?? null,
          ...(classified.details ?? {}),
          runtime: RUNTIME_NAME,
        },
        extra: {
          hint: classified.hint,
          provider: config?.provider ?? 'unknown',
          host: config?.host ?? 'smtp.zoho.eu',
          port: config?.port ?? 465,
          from: config?.senderEmail ?? DEFAULT_SENDER_EMAIL,
          durationMs,
          sourceKeys: config?.sourceKeys ?? null,
        },
      },
      corsHeaders
    );
  }
};

export const onRequest = async (context: { request: Request; env: Env }) => {
  const corsHeaders = safeCorsHeaders(context?.request);
  try {
    const method = String(context?.request?.method || 'GET').toUpperCase();
    if (method === 'OPTIONS') return await onRequestOptions(context);
    if (method === 'GET') return await onRequestGet(context);
    if (method === 'POST') return await onRequestPost(context);

    return jsonResponse(
      {
        ok: false,
        status: 405,
        error: `Method ${method} is not supported. Use GET for status or POST to run a live mail diagnostic.`,
        code: 'METHOD_NOT_SUPPORTED',
        details: { method, allowed: ['GET', 'POST', 'OPTIONS'], runtime: RUNTIME_NAME },
      },
      corsHeaders
    );
  } catch (err: any) {
    const classified = classifySmtpError(err);
    return jsonResponse(
      {
        ok: false,
        status: 502,
        error: classified.detail || 'Unexpected runtime failure in /api/admin/zoho-test.',
        code: 'UNCAUGHT_FUNCTION_ERROR',
        details: { hint: classified.hint, runtime: RUNTIME_NAME },
        extra: { hint: classified.hint },
      },
      corsHeaders
    );
  }
};

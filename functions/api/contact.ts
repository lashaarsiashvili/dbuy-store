// Cloudflare Pages Function: /api/contact
// Uses shared Zoho Mail SMTP helper (WorkerMailer + port 465 raw SMTPS socket fallback)
// Reads credentials strictly from Cloudflare environment variables (never hardcoded).

import {
  classifySmtpError,
  escapeHtml,
  inspectZohoSmtpConfig,
  sendZohoTransactionalEmail,
  stripCrlf,
  ZohoSmtpEnv,
} from '../_helpers/zohoMailer';

interface Env extends ZohoSmtpEnv {
  ADMIN_EMAIL?: string;
  SUPPORT_EMAIL?: string;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Slug, Authorization, X-Requested-With',
  'Access-Control-Max-Age': '86400',
};

function jsonResponse(payload: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0',
    },
  });
}

export const onRequestOptions = async () => {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
};

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  try {
    const body = (await context.request.json().catch(() => ({}))) as Record<string, unknown>;

    const rawName = String(body.name ?? '').trim();
    const rawEmail = String(body.email ?? '').trim();
    const rawOrderNumber = body.orderNumber ? String(body.orderNumber).trim() : '';
    const rawSubject = body.subject ? String(body.subject).trim() : '';
    const rawMessage = String(body.message ?? '').trim();

    if (!rawName || !rawEmail || !rawMessage) {
      return jsonResponse(
        { success: false, error: 'Name, email, and message are required.' },
        400
      );
    }

    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(rawEmail)) {
      return jsonResponse(
        { success: false, error: 'Please provide a valid email address.' },
        400
      );
    }

    const smtpConfig = inspectZohoSmtpConfig(context.env);
    if (!smtpConfig.configured) {
      return jsonResponse(
        {
          success: false,
          code: 'MISSING_SMTP_ENV',
          error: 'Email service is not configured.',
        },
        503
      );
    }

    const adminEmail = (context.env?.ADMIN_EMAIL || 'lashaarsiashvili@gmail.com').trim();
    const supportEmail = (context.env?.SUPPORT_EMAIL || 'support@dbuystore.com').trim();
    const recipients = Array.from(new Set([supportEmail, adminEmail].filter(Boolean)));

    const safeName = escapeHtml(rawName);
    const safeEmail = escapeHtml(rawEmail);
    const safeOrderNumber = escapeHtml(rawOrderNumber);
    const safeSubject = escapeHtml(rawSubject || 'General Inquiry');
    const safeMessage = escapeHtml(rawMessage);
    const mailtoEmail = escapeHtml(encodeURIComponent(rawEmail));
    const mailtoSubject = escapeHtml(encodeURIComponent(rawSubject || 'Your Inquiry'));
    const headerName = stripCrlf(rawName);
    const headerEmail = stripCrlf(rawEmail);
    const headerSubject = stripCrlf(rawSubject || 'New Inquiry');

    const formattedDate =
      new Date().toLocaleString('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'UTC',
      }) + ' UTC';

    // 1. Support team notification email (matching official DBUY styling)
    const notificationHtml = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>New Support Ticket - DBUY Store</title>
        </head>
        <body style="margin: 0; padding: 24px; background-color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 620px; margin: 0 auto; background-color: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 10px 25px -5px rgba(15, 23, 42, 0.08);">
            <tr>
              <td style="background-color: #0f172a; padding: 28px 32px; text-align: left;">
                <table width="100%" cellspacing="0" cellpadding="0">
                  <tr>
                    <td>
                      <span style="font-size: 22px; font-weight: 900; letter-spacing: -0.5px; color: #ffffff;">DBUY<span style="color: #3b82f6;">.</span> STORE</span>
                    </td>
                    <td style="text-align: right;">
                      <span style="display: inline-block; background-color: rgba(37, 99, 235, 0.2); border: 1px solid rgba(59, 130, 246, 0.4); color: #60a5fa; padding: 4px 12px; border-radius: 9999px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;">
                        New Support Ticket
                      </span>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <tr>
              <td style="padding: 32px;">
                <h1 style="margin: 0 0 8px 0; font-size: 18px; font-weight: 800; color: #0f172a;">Customer Inquiry Received</h1>
                <p style="margin: 0 0 24px 0; font-size: 13px; color: #64748b; line-height: 1.5;">
                  A new message has been submitted via the DBUY Store contact form and assigned to <strong>support@dbuystore.com</strong>.
                </p>

                <table width="100%" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; margin-bottom: 24px; font-size: 13px;">
                  <tr>
                    <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: 600; width: 35%;">Customer Name:</td>
                    <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; color: #0f172a; font-weight: 700;">${safeName}</td>
                  </tr>
                  <tr>
                    <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: 600;">Email Address:</td>
                    <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; color: #2563eb; font-weight: 700;">
                      <a href="mailto:${mailtoEmail}" style="color: #2563eb; text-decoration: none;">${safeEmail}</a>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: 600;">Order Number:</td>
                    <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; color: #0f172a; font-weight: 600;">
                      ${rawOrderNumber ? `<span style="background-color: #eff6ff; color: #1d4ed8; padding: 2px 8px; border-radius: 6px; font-family: monospace; font-weight: 700;">#${safeOrderNumber}</span>` : '<span style="color: #94a3b8;">None Provided</span>'}
                    </td>
                  </tr>
                  <tr>
                    <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-weight: 600;">Subject Topic:</td>
                    <td style="padding: 12px 16px; border-bottom: 1px solid #e2e8f0; color: #0f172a; font-weight: 600;">${safeSubject}</td>
                  </tr>
                  <tr>
                    <td style="padding: 12px 16px; color: #64748b; font-weight: 600;">Received Time:</td>
                    <td style="padding: 12px 16px; color: #475569; font-size: 12px;">${formattedDate}</td>
                  </tr>
                </table>

                <div style="margin-bottom: 28px;">
                  <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: #475569; margin-bottom: 8px;">Customer Message:</div>
                  <div style="background-color: #f8fafc; border: 1px solid #cbd5e1; border-left: 4px solid #2563eb; border-radius: 8px; padding: 18px; font-size: 14px; color: #1e293b; line-height: 1.6; white-space: pre-wrap; word-break: break-word;">${safeMessage}</div>
                </div>

                <div style="text-align: center; margin-bottom: 8px;">
                  <a href="mailto:${mailtoEmail}?subject=Re:%20[DBUY%20Support]%20${mailtoSubject}" style="display: inline-block; background-color: #2563eb; color: #ffffff; font-size: 13px; font-weight: 700; text-decoration: none; padding: 12px 28px; border-radius: 10px; box-shadow: 0 4px 12px rgba(37, 99, 235, 0.25);">
                    ✉️ Reply to ${safeName} (${safeEmail})
                  </a>
                </div>
              </td>
            </tr>

            <tr>
              <td style="background-color: #f8fafc; border-top: 1px solid #e2e8f0; padding: 20px 32px; text-align: center; font-size: 12px; color: #94a3b8; line-height: 1.5;">
                Dispatched directly to <strong style="color: #64748b;">support@dbuystore.com</strong><br />
                © ${new Date().getFullYear()} DBUY Store LLC. All customer rights reserved.
              </td>
            </tr>
          </table>
        </body>
      </html>
    `;

    // 2. Customer auto-acknowledgement email
    const customerAckHtml = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>We Received Your Message - DBUY Store</title>
        </head>
        <body style="margin: 0; padding: 24px; background-color: #f1f5f9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 10px 25px -5px rgba(15, 23, 42, 0.08);">
            <tr>
              <td style="background-color: #2563eb; padding: 28px 32px; text-align: center; color: #ffffff;">
                <div style="font-size: 24px; font-weight: 900; letter-spacing: -0.5px; margin-bottom: 4px;">DBUY<span style="color: #93c5fd;">.</span> STORE</div>
                <div style="font-size: 13px; font-weight: 500; color: #bfdbfe;">Customer Care & Support</div>
              </td>
            </tr>
            <tr>
              <td style="padding: 32px;">
                <h1 style="margin: 0 0 12px 0; font-size: 18px; font-weight: 800; color: #0f172a;">Thank You for Reaching Out, ${safeName}!</h1>
                <p style="margin: 0 0 16px 0; font-size: 14px; color: #334155; line-height: 1.6;">
                  We have successfully received your inquiry and forwarded it directly to our customer support team at <strong>support@dbuystore.com</strong>.
                </p>
                <p style="margin: 0 0 24px 0; font-size: 14px; color: #334155; line-height: 1.6;">
                  Our team is reviewing your message and will respond to <strong>${safeEmail}</strong> within <strong>12 to 24 business hours</strong>.
                </p>
                <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px; margin-bottom: 24px;">
                  <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: #64748b; margin-bottom: 6px;">Your Inquiry Summary:</div>
                  <div style="font-size: 13px; font-weight: 600; color: #0f172a; margin-bottom: 4px;">Subject: ${safeSubject}</div>
                  <div style="font-size: 13px; color: #475569; font-style: italic; line-height: 1.5; white-space: pre-wrap;">"${safeMessage}"</div>
                </div>
                <p style="margin: 0; font-size: 14px; color: #334155; line-height: 1.6;">
                  Best regards,<br />
                  <strong style="color: #0f172a;">DBUY Customer Care Team</strong><br />
                  <a href="mailto:support@dbuystore.com" style="color: #2563eb; text-decoration: none; font-weight: 600;">support@dbuystore.com</a>
                </p>
              </td>
            </tr>
          </table>
        </body>
      </html>
    `;

    // 1. Primary dispatch via shared zohoMailer helper
    let sendResult: { method: string; host: string; port: number; from: string; to: string[] };
    try {
      sendResult = await sendZohoTransactionalEmail(context.env, {
        fromName: 'DBUY Contact Form',
        to: recipients,
        replyTo: headerEmail,
        replyToName: headerName,
        subject: `[DBUY Support] ${headerSubject} from ${headerName} (${headerEmail})`,
        html: notificationHtml,
        text: `Customer: ${rawName}\nEmail: ${rawEmail}\nOrder #: ${rawOrderNumber || 'N/A'}\nSubject: ${headerSubject}\n\nMessage:\n${rawMessage}`,
      });
    } catch (sendErr: any) {
      const classified = classifySmtpError(sendErr);
      console.error('[Cloudflare Pages Function] Contact dispatch failed:', classified.code, classified.detail);
      return jsonResponse(
        {
          success: false,
          code: classified.code,
          error: 'Failed to dispatch email to support@dbuystore.com',
        },
        classified.status
      );
    }

    // 2. Non-blocking customer auto-acknowledgement via the same shared helper
    try {
      sendZohoTransactionalEmail(context.env, {
        fromName: 'DBUY Customer Care',
        to: headerEmail,
        subject: `Message Received - DBUY Customer Care [${headerSubject}]`,
        html: customerAckHtml,
        text: `Hello ${rawName},\n\nWe received your message regarding "${headerSubject}". Our team will respond shortly.\n\nBest regards,\nDBUY Support Team`,
      }).catch(() => {});
    } catch {}

    return jsonResponse(
      {
        success: true,
        message: 'Message successfully sent to DBUY Support',
        method: sendResult.method,
      },
      200
    );
  } catch (err: any) {
    console.error('[Cloudflare Pages Function] Contact Error:', err);
    return jsonResponse(
      { success: false, error: 'Failed to dispatch email' },
      500
    );
  }
};

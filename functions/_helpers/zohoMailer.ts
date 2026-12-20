// Cloudflare Workers / Pages compatible Zoho Mail SMTP sender
// Reads credentials strictly from environment variables (never hardcoded)

// @ts-ignore
import { connect } from 'cloudflare:sockets';
import { WorkerMailer } from 'worker-mailer';

export interface ZohoSmtpEnv {
  ZOHO_SMTP_HOST?: string;
  ZOHO_SMTP_PORT?: string | number;
  ZOHO_SMTP_USER?: string;
  ZOHO_SMTP_PASS?: string;
  // Optional legacy env aliases (still strictly from env, never hardcoded)
  SMTP_HOST?: string;
  SMTP_PORT?: string | number;
  ZOHO_EMAIL?: string;
  ZOHO_USER?: string;
  ZOHO_PASSWORD?: string;
  ZOHO_APP_PASSWORD?: string;
  SMTP_USER?: string;
  SMTP_PASS?: string;
  SMTP_FROM_NAME?: string;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface SendZohoEmailParams {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  fromName?: string;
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

function utf8ToBase64(str: string): string {
  return uint8ArrayToBase64(new TextEncoder().encode(str));
}

async function sendRawSmtpsOverSocket(options: {
  host: string;
  port: number;
  user: string;
  pass: string;
  fromName: string;
  to: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
}): Promise<void> {
  const socket = connect(
    { hostname: options.host, port: options.port },
    { secureTransport: 'on', allowHalfOpen: false }
  );

  const writer = socket.writable.getWriter();
  const reader = socket.readable.getReader();
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  async function readResponse(): Promise<string> {
    let result = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      result += decoder.decode(value, { stream: true });
      const lines = result.split('\r\n').filter(Boolean);
      const lastLine = lines[lines.length - 1];
      if (lastLine && /^\d{3} /.test(lastLine)) {
        break;
      }
    }
    return result;
  }

  async function sendCommand(cmd: string, expectedCode?: number): Promise<string> {
    await writer.write(encoder.encode(cmd + '\r\n'));
    const response = await readResponse();
    if (expectedCode) {
      const lines = response.split('\r\n').filter(Boolean);
      const lastLine = lines[lines.length - 1] || '';
      if (!lastLine.startsWith(String(expectedCode))) {
        throw new Error(`SMTP error (${expectedCode} expected): ${response.trim()}`);
      }
    }
    return response;
  }

  try {
    const greeting = await readResponse();
    if (!greeting.startsWith('220')) {
      throw new Error(`Invalid SMTP greeting from ${options.host}: ${greeting.trim()}`);
    }

    await sendCommand('EHLO dbuystore.com', 250);
    await sendCommand('AUTH LOGIN', 334);
    await sendCommand(utf8ToBase64(options.user), 334);
    await sendCommand(utf8ToBase64(options.pass), 235);
    await sendCommand(`MAIL FROM:<${options.user}>`, 250);
    await sendCommand(`RCPT TO:<${options.to}>`, 250);
    await sendCommand('DATA', 354);

    const boundary = `----=_DBUY_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const encodedSubject = `=?UTF-8?B?${utf8ToBase64(options.subject)}?=`;
    const base64Text = utf8ToBase64(options.text);
    const base64Html = utf8ToBase64(options.html);

    const headers = [
      `From: "${options.fromName}" <${options.user}>`,
      `To: <${options.to}>`,
      ...(options.replyTo ? [`Reply-To: ${options.replyTo}`] : []),
      `Subject: ${encodedSubject}`,
      `Date: ${new Date().toUTCString()}`,
      `MIME-Version: 1.0`,
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
    ];

    const mimePayload = [
      ...headers,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      base64Text,
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      base64Html,
      `--${boundary}--`,
      '.',
    ].join('\r\n');

    await sendCommand(mimePayload, 250);
    try {
      await sendCommand('QUIT');
    } catch {}
  } finally {
    try {
      await writer.close();
    } catch {}
    try {
      await socket.close();
    } catch {}
  }
}

export function resolveZohoSmtpConfig(env: ZohoSmtpEnv | undefined) {
  const host = String(env?.ZOHO_SMTP_HOST || env?.SMTP_HOST || 'smtp.zoho.com').trim();
  const portRaw = Number(env?.ZOHO_SMTP_PORT || env?.SMTP_PORT || 465);
  const port = Number.isFinite(portRaw) && portRaw > 0 ? portRaw : 465;
  const user = String(
    env?.ZOHO_SMTP_USER || env?.ZOHO_EMAIL || env?.ZOHO_USER || env?.SMTP_USER || ''
  ).trim();
  const pass = String(
    env?.ZOHO_SMTP_PASS || env?.ZOHO_PASSWORD || env?.ZOHO_APP_PASSWORD || env?.SMTP_PASS || ''
  ).trim();
  const fromName = String(env?.SMTP_FROM_NAME || 'DBUY Store').trim();

  if (!user || !pass) {
    throw new Error(
      'Zoho SMTP credentials are not configured. Set ZOHO_SMTP_USER (or ZOHO_EMAIL) and ZOHO_PASSWORD in Cloudflare environment variables.'
    );
  }

  return { host, port, user, pass, fromName };
}

export async function sendZohoTransactionalEmail(
  env: ZohoSmtpEnv | undefined,
  params: SendZohoEmailParams
): Promise<{ method: string; host: string; port: number; from: string }> {
  const { host, port, user, pass, fromName } = resolveZohoSmtpConfig(env);
  const senderName = params.fromName || fromName;
  const secure = port === 465;

  try {
    await WorkerMailer.send(
      {
        host,
        port,
        secure,
        authType: ['login', 'plain'],
        credentials: {
          username: user,
          password: pass,
        },
        socketTimeoutMs: 15000,
        responseTimeoutMs: 15000,
      },
      {
        from: { name: senderName, email: user },
        to: [{ email: params.to }],
        reply: { name: senderName, email: params.replyTo || user },
        subject: params.subject,
        html: params.html,
        text: params.text,
      }
    );
    return { method: 'WorkerMailer', host, port, from: user };
  } catch (wmErr: any) {
    // Direct SMTPS socket fallback for port 465 SSL
    if (port === 465) {
      await sendRawSmtpsOverSocket({
        host,
        port,
        user,
        pass,
        fromName: senderName,
        to: params.to,
        replyTo: params.replyTo || user,
        subject: params.subject,
        html: params.html,
        text: params.text,
      });
      return { method: 'DirectSMTPS', host, port, from: user };
    }
    throw new Error(wmErr?.message || 'Failed to send email via Zoho SMTP');
  }
}

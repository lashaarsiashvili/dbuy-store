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
  ADMIN_EMAIL?: string;
  SUPPORT_EMAIL?: string;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function stripCrlf(value: unknown): string {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
}

export interface SendZohoEmailParams {
  to: string | string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  replyToName?: string;
  fromName?: string;
}

export interface ZohoSmtpConfigStatus {
  configured: boolean;
  host: string;
  port: number;
  user: string;
  fromName: string;
  hasUser: boolean;
  hasPass: boolean;
  missing: string[];
  sourceKeys: {
    hostKey: string | null;
    portKey: string | null;
    userKey: string | null;
    passKey: string | null;
  };
}

export class ZohoSmtpConfigError extends Error {
  readonly status = 503;
  readonly code = 'MISSING_SMTP_ENV';
  readonly missing: string[];

  constructor(message: string, missing: string[]) {
    super(message);
    this.name = 'ZohoSmtpConfigError';
    this.missing = missing;
  }
}

export interface ClassifiedSmtpError {
  code: string;
  status: number;
  detail: string;
  hint: string;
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

function sanitizeEmailAddress(email: string): string {
  return stripCrlf(email).replace(/[<>]/g, '').trim();
}

function pickEnvValue(
  env: ZohoSmtpEnv | undefined,
  keys: Array<keyof ZohoSmtpEnv>
): { key: string | null; value: string } {
  for (const key of keys) {
    const raw = env?.[key];
    if (raw !== undefined && raw !== null) {
      const val = String(raw).trim();
      if (val) return { key: String(key), value: val };
    }
  }
  return { key: null, value: '' };
}

export function inspectZohoSmtpConfig(env: ZohoSmtpEnv | undefined): ZohoSmtpConfigStatus {
  const hostPick = pickEnvValue(env, ['ZOHO_SMTP_HOST', 'SMTP_HOST']);
  const portPick = pickEnvValue(env, ['ZOHO_SMTP_PORT', 'SMTP_PORT']);
  const userPick = pickEnvValue(env, ['ZOHO_SMTP_USER', 'ZOHO_EMAIL', 'ZOHO_USER', 'SMTP_USER']);
  const passPick = pickEnvValue(env, [
    'ZOHO_SMTP_PASS',
    'ZOHO_PASSWORD',
    'ZOHO_APP_PASSWORD',
    'SMTP_PASS',
  ]);
  const fromNamePick = pickEnvValue(env, ['SMTP_FROM_NAME']);

  const host = hostPick.value || 'smtp.zoho.eu';
  const portRaw = Number(portPick.value || 465);
  const port = Number.isFinite(portRaw) && portRaw > 0 ? portRaw : 465;
  const user = userPick.value;
  const hasUser = Boolean(user);
  const hasPass = Boolean(passPick.value);
  const fromName = fromNamePick.value || 'DBUY Store';

  const missing: string[] = [];
  if (!hasUser) {
    missing.push('ZOHO_SMTP_USER (or ZOHO_EMAIL / ZOHO_USER / SMTP_USER)');
  }
  if (!hasPass) {
    missing.push('ZOHO_SMTP_PASS (or ZOHO_PASSWORD / ZOHO_APP_PASSWORD / SMTP_PASS)');
  }

  return {
    configured: hasUser && hasPass,
    host,
    port,
    user,
    fromName,
    hasUser,
    hasPass,
    missing,
    sourceKeys: {
      hostKey: hostPick.key,
      portKey: portPick.key,
      userKey: userPick.key,
      passKey: passPick.key,
    },
  };
}

export function resolveZohoSmtpConfig(env: ZohoSmtpEnv | undefined) {
  const status = inspectZohoSmtpConfig(env);
  const passPick = pickEnvValue(env, [
    'ZOHO_SMTP_PASS',
    'ZOHO_PASSWORD',
    'ZOHO_APP_PASSWORD',
    'SMTP_PASS',
  ]);

  if (!status.configured || !passPick.value) {
    throw new ZohoSmtpConfigError(
      `Zoho SMTP credentials are not configured on Cloudflare Pages. Missing: ${status.missing.join(', ')}.`,
      status.missing
    );
  }

  return {
    host: status.host,
    port: status.port,
    user: status.user,
    pass: passPick.value,
    fromName: status.fromName,
  };
}

export function classifySmtpError(err: unknown, secretToScrub?: string): ClassifiedSmtpError {
  if (err instanceof ZohoSmtpConfigError) {
    return {
      code: err.code,
      status: 503,
      detail: err.message,
      hint: 'Add the missing Zoho SMTP environment variables in Cloudflare Pages → Settings → Environment variables, then redeploy.',
    };
  }

  let detail = err instanceof Error ? err.message : String(err || 'Unknown SMTP error');
  if (secretToScrub && secretToScrub.length >= 4) {
    detail = detail.split(secretToScrub).join('***');
  }
  detail = detail.trim() || 'Unknown SMTP error';
  const lower = detail.toLowerCase();

  if (
    lower.includes('535') ||
    lower.includes('invalid login') ||
    lower.includes('authentication failed') ||
    lower.includes('bad credentials')
  ) {
    return {
      code: 'SMTP_AUTH_FAILED',
      status: 502,
      detail,
      hint: 'Zoho rejected the login credentials (535). Verify the full email address in ZOHO_SMTP_USER and use a Zoho App-Specific Password in ZOHO_SMTP_PASS if 2FA is enabled.',
    };
  }

  if (lower.includes('554') || lower.includes('5.7.8') || lower.includes('access restricted')) {
    return {
      code: 'SMTP_ACCESS_RESTRICTED',
      status: 502,
      detail,
      hint: 'Zoho returned 554 5.7.8 Access Restricted. External SMTP requires a Zoho paid plan (Mail Lite or higher) or an alternative SMTP relay (e.g. Brevo / Gmail App Password).',
    };
  }

  if (
    lower.includes('550') ||
    lower.includes('553') ||
    lower.includes('relaying denied') ||
    lower.includes('sender address') ||
    lower.includes('not allowed to send')
  ) {
    return {
      code: 'SMTP_SENDER_REJECTED',
      status: 502,
      detail,
      hint: 'The SMTP server rejected the sender or recipient address. Confirm ZOHO_SMTP_USER matches the authenticated mailbox.',
    };
  }

  if (
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('etimedout') ||
    lower.includes('econnrefused') ||
    lower.includes('socket') ||
    lower.includes('greeting') ||
    lower.includes('dns') ||
    lower.includes('enotfound')
  ) {
    return {
      code: 'SMTP_CONNECTION_FAILED',
      status: 502,
      detail,
      hint: 'Could not establish a TLS SMTP session. Verify ZOHO_SMTP_HOST matches your Zoho data center (smtp.zoho.eu vs smtp.zoho.com) and ZOHO_SMTP_PORT is 465 (SSL) or 587 (STARTTLS).',
    };
  }

  return {
    code: 'SMTP_ERROR',
    status: 502,
    detail,
    hint: 'Check ZOHO_SMTP_HOST, ZOHO_SMTP_PORT, ZOHO_SMTP_USER, and ZOHO_SMTP_PASS in Cloudflare Pages Environment variables.',
  };
}

async function sendRawSmtpsOverSocket(options: {
  host: string;
  port: number;
  user: string;
  pass: string;
  fromName: string;
  to: string[];
  replyTo?: string;
  replyToName?: string;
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

  const safeFromName = stripCrlf(options.fromName).replace(/["\\]/g, '');
  const safeUser = sanitizeEmailAddress(options.user);
  const safeRecipients = options.to.map(sanitizeEmailAddress).filter(Boolean);
  const safeSubject = stripCrlf(options.subject);
  const safeReplyToEmail = options.replyTo ? sanitizeEmailAddress(options.replyTo) : '';
  const safeReplyToName = stripCrlf(options.replyToName || '').replace(/["\\]/g, '');

  try {
    const greeting = await readResponse();
    if (!greeting.startsWith('220')) {
      throw new Error(`Invalid SMTP greeting from ${options.host}: ${greeting.trim()}`);
    }

    await sendCommand('EHLO dbuystore.com', 250);
    await sendCommand('AUTH LOGIN', 334);
    await sendCommand(utf8ToBase64(safeUser), 334);
    await sendCommand(utf8ToBase64(options.pass), 235);
    await sendCommand(`MAIL FROM:<${safeUser}>`, 250);
    for (const recipient of safeRecipients) {
      await sendCommand(`RCPT TO:<${recipient}>`, 250);
    }
    await sendCommand('DATA', 354);

    const boundary = `----=_DBUY_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const encodedSubject = `=?UTF-8?B?${utf8ToBase64(safeSubject)}?=`;
    const base64Text = utf8ToBase64(options.text);
    const base64Html = utf8ToBase64(options.html);

    const replyHeader = safeReplyToEmail
      ? safeReplyToName
        ? `Reply-To: "${safeReplyToName}" <${safeReplyToEmail}>`
        : `Reply-To: <${safeReplyToEmail}>`
      : null;

    const headers = [
      `From: "${safeFromName}" <${safeUser}>`,
      `To: ${safeRecipients.map((r) => `<${r}>`).join(', ')}`,
      ...(replyHeader ? [replyHeader] : []),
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

export async function sendZohoTransactionalEmail(
  env: ZohoSmtpEnv | undefined,
  params: SendZohoEmailParams
): Promise<{ method: string; host: string; port: number; from: string; to: string[] }> {
  const { host, port, user, pass, fromName } = resolveZohoSmtpConfig(env);
  const senderName = stripCrlf(params.fromName || fromName) || 'DBUY Store';
  const secure = port === 465;

  const recipientList = (Array.isArray(params.to) ? params.to : [params.to])
    .map(sanitizeEmailAddress)
    .filter((addr) => addr && addr.includes('@'));

  if (recipientList.length === 0) {
    throw new Error('At least one valid recipient email address is required.');
  }

  const replyToEmail = params.replyTo ? sanitizeEmailAddress(params.replyTo) : user;
  const replyToName = stripCrlf(params.replyToName || senderName) || senderName;
  const subject = stripCrlf(params.subject);

  const scrub = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err || 'Failed to send email via Zoho SMTP');
    return pass && pass.length >= 4 ? raw.split(pass).join('***') : raw;
  };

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
        to: recipientList.map((email) => ({ email })),
        reply: { name: replyToName, email: replyToEmail },
        subject,
        html: params.html,
        text: params.text,
      }
    );
    return { method: 'WorkerMailer', host, port, from: user, to: recipientList };
  } catch (wmErr: any) {
    // Direct SMTPS socket fallback for port 465 SSL
    if (port === 465) {
      try {
        await sendRawSmtpsOverSocket({
          host,
          port,
          user,
          pass,
          fromName: senderName,
          to: recipientList,
          replyTo: replyToEmail,
          replyToName,
          subject,
          html: params.html,
          text: params.text,
        });
        return { method: 'DirectSMTPS', host, port, from: user, to: recipientList };
      } catch (socketErr: any) {
        throw new Error(scrub(socketErr));
      }
    }
    throw new Error(scrub(wmErr));
  }
}

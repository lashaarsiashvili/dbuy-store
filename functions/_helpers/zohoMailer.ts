// Cloudflare Workers / Pages compatible transactional email sender & diagnostics
// Primary transport (recommended for Cloudflare Pages): Brevo HTTP API v3 (https://api.brevo.com/v3/smtp/email)
// Fallback transport: dynamically imported cloudflare:sockets direct SMTP with strict timeouts (no worker-mailer)
// Strictly reads credentials from environment variables (never hardcoded).

export interface ZohoSmtpEnv {
  // Brevo HTTP API (recommended on Cloudflare Pages Functions — avoids TCP SMTP blocks & 502 hangs)
  BREVO_API_KEY?: string;
  BREVO_SENDER_EMAIL?: string;
  BREVO_SENDER_NAME?: string;
  // Zoho Mail SMTP (fallback when Brevo is not configured)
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
  SMTP_FROM_EMAIL?: string;
  SMTP_FROM_NAME?: string;
  ADMIN_EMAIL?: string;
  SUPPORT_EMAIL?: string;
}

export const DEFAULT_SENDER_EMAIL = 'support@dbuystore.com';
export const DEFAULT_SENDER_NAME = 'DBUY Store';
export const BREVO_API_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';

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
  fromEmail?: string;
  preferredTransport?: 'auto' | 'brevo' | 'smtp';
}

export interface SendEmailResult {
  method: string;
  provider: 'brevo' | 'zoho-smtp';
  host: string;
  port: number;
  from: string;
  to: string[];
  messageId?: string;
}

export interface ZohoSmtpConfigStatus {
  configured: boolean;
  provider: 'brevo' | 'zoho-smtp' | 'none';
  brevoConfigured: boolean;
  hasBrevoKey: boolean;
  smtpConfigured: boolean;
  senderEmail: string;
  host: string;
  port: number;
  user: string;
  fromName: string;
  hasUser: boolean;
  hasPass: boolean;
  missing: string[];
  sourceKeys: {
    brevoKey: string | null;
    brevoSenderKey: string | null;
    hostKey: string | null;
    portKey: string | null;
    userKey: string | null;
    passKey: string | null;
  };
}

export interface TcpSmtpProbeResult {
  supported: boolean;
  reachable: boolean;
  host: string;
  port: number;
  greeting: string | null;
  code: string | null;
  error: string | null;
  durationMs: number;
}

export class ZohoSmtpConfigError extends Error {
  readonly status = 503;
  readonly code: string;
  readonly missing: string[];

  constructor(message: string, missing: string[], code = 'MISSING_SMTP_ENV') {
    super(message);
    this.name = 'ZohoSmtpConfigError';
    this.code = code;
    this.missing = missing;
  }
}

export class MailTransportError extends Error {
  readonly status: number;
  readonly code: string;
  readonly hint: string;
  readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    options: {
      code: string;
      status?: number;
      hint?: string;
      details?: Record<string, unknown>;
    }
  ) {
    super(message);
    this.name = 'MailTransportError';
    this.code = options.code;
    this.status = options.status ?? 502;
    this.hint =
      options.hint ||
      'Configure BREVO_API_KEY in Cloudflare Pages Environment Variables and verify support@dbuystore.com as a sender in Brevo.';
    this.details = options.details;
  }
}

export interface ClassifiedSmtpError {
  code: string;
  status: number;
  detail: string;
  hint: string;
  details?: Record<string, unknown>;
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

function scrubSecret(text: string, secret?: string): string {
  if (!secret || secret.length < 4) return text;
  return text.split(secret).join('***');
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, errorMessage: string, code: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new MailTransportError(errorMessage, { code, status: 502 }));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function pickEnvValue(
  env: ZohoSmtpEnv | undefined,
  keys: Array<keyof ZohoSmtpEnv>
): { key: string | null; value: string } {
  if (!env || typeof env !== 'object') return { key: null, value: '' };
  for (const key of keys) {
    try {
      const raw = env[key];
      if (raw !== undefined && raw !== null) {
        const val = String(raw).trim();
        if (val) return { key: String(key), value: val };
      }
    } catch {
      // Ignore unreadable binding properties
    }
  }
  return { key: null, value: '' };
}

export function inspectZohoSmtpConfig(env: ZohoSmtpEnv | undefined): ZohoSmtpConfigStatus {
  const brevoKeyPick = pickEnvValue(env, ['BREVO_API_KEY']);
  const brevoSenderPick = pickEnvValue(env, [
    'BREVO_SENDER_EMAIL',
    'SMTP_FROM_EMAIL',
    'SUPPORT_EMAIL',
  ]);
  const brevoNamePick = pickEnvValue(env, ['BREVO_SENDER_NAME', 'SMTP_FROM_NAME']);

  const hostPick = pickEnvValue(env, ['ZOHO_SMTP_HOST', 'SMTP_HOST']);
  const portPick = pickEnvValue(env, ['ZOHO_SMTP_PORT', 'SMTP_PORT']);
  const userPick = pickEnvValue(env, ['ZOHO_SMTP_USER', 'ZOHO_EMAIL', 'ZOHO_USER', 'SMTP_USER']);
  const passPick = pickEnvValue(env, [
    'ZOHO_SMTP_PASS',
    'ZOHO_PASSWORD',
    'ZOHO_APP_PASSWORD',
    'SMTP_PASS',
  ]);

  const host = hostPick.value || 'smtp.zoho.eu';
  const portRaw = Number(portPick.value || 465);
  const port = Number.isFinite(portRaw) && portRaw > 0 && portRaw <= 65535 ? Math.floor(portRaw) : 465;
  const user = userPick.value;
  const hasBrevoKey = Boolean(brevoKeyPick.value);
  const hasUser = Boolean(user);
  const hasPass = Boolean(passPick.value);
  const brevoConfigured = hasBrevoKey;
  const smtpConfigured = hasUser && hasPass;

  const senderEmail = sanitizeEmailAddress(
    brevoSenderPick.value || user || DEFAULT_SENDER_EMAIL
  ) || DEFAULT_SENDER_EMAIL;
  const fromName = stripCrlf(brevoNamePick.value || DEFAULT_SENDER_NAME) || DEFAULT_SENDER_NAME;

  const provider: 'brevo' | 'zoho-smtp' | 'none' = brevoConfigured
    ? 'brevo'
    : smtpConfigured
    ? 'zoho-smtp'
    : 'none';

  const missing: string[] = [];
  if (!brevoConfigured && !smtpConfigured) {
    missing.push('BREVO_API_KEY (recommended HTTP mail API for Cloudflare Pages)');
    if (!hasUser) {
      missing.push('ZOHO_SMTP_USER (optional SMTP fallback)');
    }
    if (!hasPass) {
      missing.push('ZOHO_SMTP_PASS (optional SMTP fallback)');
    }
  }

  return {
    configured: brevoConfigured || smtpConfigured,
    provider,
    brevoConfigured,
    hasBrevoKey,
    smtpConfigured,
    senderEmail,
    host: brevoConfigured ? 'api.brevo.com' : host,
    port: brevoConfigured ? 443 : port,
    user: brevoConfigured ? senderEmail : user || senderEmail,
    fromName,
    hasUser,
    hasPass,
    missing,
    sourceKeys: {
      brevoKey: brevoKeyPick.key,
      brevoSenderKey: brevoSenderPick.key,
      hostKey: hostPick.key,
      portKey: portPick.key,
      userKey: userPick.key,
      passKey: passPick.key,
    },
  };
}

export function resolveZohoSmtpConfig(env: ZohoSmtpEnv | undefined) {
  const hostPick = pickEnvValue(env, ['ZOHO_SMTP_HOST', 'SMTP_HOST']);
  const portPick = pickEnvValue(env, ['ZOHO_SMTP_PORT', 'SMTP_PORT']);
  const userPick = pickEnvValue(env, ['ZOHO_SMTP_USER', 'ZOHO_EMAIL', 'ZOHO_USER', 'SMTP_USER']);
  const passPick = pickEnvValue(env, [
    'ZOHO_SMTP_PASS',
    'ZOHO_PASSWORD',
    'ZOHO_APP_PASSWORD',
    'SMTP_PASS',
  ]);
  const fromNamePick = pickEnvValue(env, ['BREVO_SENDER_NAME', 'SMTP_FROM_NAME']);

  const missing: string[] = [];
  if (!userPick.value) {
    missing.push('ZOHO_SMTP_USER (or ZOHO_EMAIL / ZOHO_USER / SMTP_USER)');
  }
  if (!passPick.value) {
    missing.push('ZOHO_SMTP_PASS (or ZOHO_PASSWORD / ZOHO_APP_PASSWORD / SMTP_PASS)');
  }

  if (missing.length > 0) {
    throw new ZohoSmtpConfigError(
      `Email credentials are not configured on Cloudflare Pages. Set BREVO_API_KEY (recommended HTTP API) or missing SMTP vars: ${missing.join(', ')}.`,
      missing,
      'MISSING_SMTP_ENV'
    );
  }

  const portRaw = Number(portPick.value || 465);
  const port = Number.isFinite(portRaw) && portRaw > 0 && portRaw <= 65535 ? Math.floor(portRaw) : 465;

  return {
    host: hostPick.value || 'smtp.zoho.eu',
    port,
    user: userPick.value,
    pass: passPick.value,
    fromName: stripCrlf(fromNamePick.value || DEFAULT_SENDER_NAME) || DEFAULT_SENDER_NAME,
  };
}

export function classifySmtpError(err: unknown, secretToScrub?: string): ClassifiedSmtpError {
  if (err instanceof ZohoSmtpConfigError) {
    return {
      code: err.code,
      status: 503,
      detail: scrubSecret(err.message, secretToScrub),
      hint: 'Add BREVO_API_KEY (recommended HTTP mail API with support@dbuystore.com verified in Brevo) in Cloudflare Pages → Settings → Environment variables, then redeploy.',
      details: { missing: err.missing },
    };
  }

  if (err instanceof MailTransportError) {
    return {
      code: err.code,
      status: err.status,
      detail: scrubSecret(err.message, secretToScrub),
      hint: err.hint,
      details: err.details,
    };
  }

  let detail = err instanceof Error ? err.message : String(err || 'Unknown mail transport error');
  detail = scrubSecret(detail, secretToScrub).trim() || 'Unknown mail transport error';
  const lower = detail.toLowerCase();

  if (lower.includes('cloudflare:sockets') || lower.includes('not supported') || lower.includes('cannot resolve module')) {
    return {
      code: 'SMTP_SOCKET_UNSUPPORTED',
      status: 502,
      detail,
      hint: 'Direct TCP SMTP sockets are unavailable in this Cloudflare Pages runtime. Set BREVO_API_KEY in Cloudflare Pages Environment Variables to send via Brevo HTTP API using support@dbuystore.com.',
    };
  }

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
      hint: 'Zoho rejected the login credentials (535). Verify ZOHO_SMTP_USER and use an App-Specific Password, or switch to BREVO_API_KEY (HTTP API) with support@dbuystore.com verified.',
    };
  }

  if (lower.includes('554') || lower.includes('5.7.8') || lower.includes('access restricted')) {
    return {
      code: 'SMTP_ACCESS_RESTRICTED',
      status: 502,
      detail,
      hint: 'Zoho returned 554 5.7.8 Access Restricted. Switch to BREVO_API_KEY (Brevo HTTP API) in Cloudflare Pages Environment Variables while keeping support@dbuystore.com as sender.',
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
      hint: 'The mail server rejected the sender or recipient address. Confirm support@dbuystore.com is verified in your mail provider.',
    };
  }

  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('etimedout') || lower.includes('abort')) {
    return {
      code: 'SMTP_TIMEOUT',
      status: 502,
      detail,
      hint: 'Outbound connection to the mail server timed out (common with direct TCP SMTP port 465 from serverless IPs). Switch to BREVO_API_KEY (HTTPS API) in Cloudflare Pages Environment Variables.',
    };
  }

  if (
    lower.includes('econnrefused') ||
    lower.includes('socket') ||
    lower.includes('greeting') ||
    lower.includes('dns') ||
    lower.includes('enotfound') ||
    lower.includes('proxy request failed') ||
    lower.includes('stream was cancelled')
  ) {
    return {
      code: 'SMTP_CONNECTION_FAILED',
      status: 502,
      detail,
      hint: 'Direct TCP SMTP connection to smtp.zoho.eu:465 failed or was blocked from Cloudflare Pages egress. Configure BREVO_API_KEY to use Brevo HTTP API with support@dbuystore.com as sender.',
    };
  }

  return {
    code: 'MAIL_DISPATCH_ERROR',
    status: 502,
    detail,
    hint: 'Check BREVO_API_KEY (recommended) or ZOHO_SMTP_* secrets in Cloudflare Pages → Settings → Environment variables.',
  };
}

type SocketConnectFn = (
  address: { hostname: string; port: number },
  options?: { secureTransport?: 'on' | 'off' | 'starttls'; allowHalfOpen?: boolean }
) => any;

async function loadCloudflareSocketsConnect(): Promise<SocketConnectFn | null> {
  try {
    // Dynamic import prevents module-load crashes when cloudflare:sockets is unsupported.
    // @ts-ignore - runtime built-in module on Cloudflare Workers/Pages
    const mod = await import('cloudflare:sockets');
    if (mod && typeof mod.connect === 'function') {
      return mod.connect as SocketConnectFn;
    }
    return null;
  } catch {
    return null;
  }
}

async function readSmtpResponse(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  decoder: TextDecoder,
  timeoutMs: number
): Promise<string> {
  let result = '';
  const deadline = Date.now() + timeoutMs;

  while (true) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new MailTransportError(
        `Timed out waiting for SMTP response after ${timeoutMs}ms`,
        {
          code: 'SMTP_TIMEOUT',
          status: 502,
          hint: 'Direct TCP SMTP timed out from Cloudflare Pages. Use BREVO_API_KEY (Brevo HTTP API) with support@dbuystore.com as sender.',
        }
      );
    }

    const chunk = await withTimeout(
      reader.read(),
      remaining,
      `Timed out waiting for SMTP socket read after ${remaining}ms`,
      'SMTP_TIMEOUT'
    );
    if (chunk.done) break;
    if (chunk.value) {
      result += decoder.decode(chunk.value, { stream: true });
      const lines = result.split(/\r?\n/).filter(Boolean);
      const lastLine = lines[lines.length - 1];
      if (lastLine && /^\d{3}(?: |$)/.test(lastLine)) {
        break;
      }
    }
  }

  return result;
}

function dotStuffMimePayload(payload: string): string {
  return payload
    .replace(/\r?\n/g, '\r\n')
    .replace(/\r\n\./g, '\r\n..');
}

export async function probeTcpSmtpSupport(
  host = 'smtp.zoho.eu',
  port = 465,
  timeoutMs = 4500
): Promise<TcpSmtpProbeResult> {
  const startedAt = Date.now();
  const safeHost = String(host || 'smtp.zoho.eu').trim();
  const safePort = Number.isFinite(port) && port > 0 && port <= 65535 ? Math.floor(port) : 465;

  const connect = await loadCloudflareSocketsConnect();
  if (!connect) {
    return {
      supported: false,
      reachable: false,
      host: safeHost,
      port: safePort,
      greeting: null,
      code: 'SMTP_SOCKET_UNSUPPORTED',
      error: 'cloudflare:sockets TCP API is not available in this runtime.',
      durationMs: Date.now() - startedAt,
    };
  }

  let socket: any = null;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  try {
    socket = connect(
      { hostname: safeHost, port: safePort },
      { secureTransport: safePort === 465 ? 'on' : 'starttls', allowHalfOpen: false }
    );

    if (socket.opened && typeof socket.opened.then === 'function') {
      await withTimeout(
        socket.opened,
        timeoutMs,
        `TCP connect to ${safeHost}:${safePort} timed out after ${timeoutMs}ms`,
        'SMTP_TIMEOUT'
      );
    }

    reader = socket.readable.getReader();
    const decoder = new TextDecoder();
    const greeting = (await readSmtpResponse(reader, decoder, Math.max(1500, timeoutMs - (Date.now() - startedAt)))).trim();
    const reachable = greeting.startsWith('220');

    return {
      supported: true,
      reachable,
      host: safeHost,
      port: safePort,
      greeting: greeting.slice(0, 240) || null,
      code: reachable ? null : 'SMTP_UNEXPECTED_GREETING',
      error: reachable ? null : `Unexpected SMTP greeting from ${safeHost}:${safePort}: ${greeting.slice(0, 180)}`,
      durationMs: Date.now() - startedAt,
    };
  } catch (err: any) {
    const classified = classifySmtpError(err);
    return {
      supported: true,
      reachable: false,
      host: safeHost,
      port: safePort,
      greeting: null,
      code: classified.code,
      error: classified.detail,
      durationMs: Date.now() - startedAt,
    };
  } finally {
    try {
      if (reader) await reader.cancel().catch(() => {});
    } catch {}
    try {
      if (reader) reader.releaseLock();
    } catch {}
    try {
      if (socket && typeof socket.close === 'function') {
        await socket.close().catch(() => {});
      }
    } catch {}
  }
}

async function sendViaBrevoHttpApi(
  env: ZohoSmtpEnv | undefined,
  params: SendZohoEmailParams,
  recipientList: string[]
): Promise<SendEmailResult> {
  const apiKeyPick = pickEnvValue(env, ['BREVO_API_KEY']);
  const apiKey = apiKeyPick.value;
  if (!apiKey) {
    throw new ZohoSmtpConfigError(
      'BREVO_API_KEY is not configured in Cloudflare Pages Environment Variables.',
      ['BREVO_API_KEY'],
      'MISSING_BREVO_API_KEY'
    );
  }

  const senderPick = pickEnvValue(env, [
    'BREVO_SENDER_EMAIL',
    'SMTP_FROM_EMAIL',
    'SUPPORT_EMAIL',
  ]);
  const senderNamePick = pickEnvValue(env, ['BREVO_SENDER_NAME', 'SMTP_FROM_NAME']);

  const senderEmail = sanitizeEmailAddress(params.fromEmail || senderPick.value || DEFAULT_SENDER_EMAIL) || DEFAULT_SENDER_EMAIL;
  const senderName = stripCrlf(params.fromName || senderNamePick.value || DEFAULT_SENDER_NAME) || DEFAULT_SENDER_NAME;
  const replyToEmail = sanitizeEmailAddress(params.replyTo || senderEmail) || senderEmail;
  const replyToName = stripCrlf(params.replyToName || senderName) || senderName;
  const subject = stripCrlf(params.subject);

  const payload: Record<string, unknown> = {
    sender: {
      name: senderName,
      email: senderEmail,
    },
    to: recipientList.map((email) => ({ email })),
    replyTo: {
      name: replyToName,
      email: replyToEmail,
    },
    subject,
    htmlContent: params.html,
    textContent: params.text,
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  let response: Response;
  let rawText = '';
  try {
    response = await fetch(BREVO_API_ENDPOINT, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'api-key': apiKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    rawText = await response.text().catch(() => '');
  } catch (err: any) {
    const msg = scrubSecret(err?.message || 'Brevo HTTP request failed', apiKey);
    const isAbort = err?.name === 'AbortError' || msg.toLowerCase().includes('abort');
    throw new MailTransportError(
      isAbort ? 'Brevo API request timed out after 12s.' : `Failed to reach Brevo API: ${msg}`,
      {
        code: isAbort ? 'BREVO_TIMEOUT' : 'BREVO_NETWORK_ERROR',
        status: 502,
        hint: 'Verify outbound HTTPS access to https://api.brevo.com/v3/smtp/email and retry.',
      }
    );
  } finally {
    clearTimeout(timeoutId);
  }

  let parsed: any = null;
  if (rawText.trim()) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const brevoMsg = scrubSecret(
      String(parsed?.message || parsed?.error || rawText.slice(0, 240) || `HTTP ${response.status}`),
      apiKey
    );
    const lower = brevoMsg.toLowerCase();

    if (response.status === 401 || response.status === 403 || lower.includes('key not found') || lower.includes('unauthorized')) {
      throw new MailTransportError(`Brevo API rejected credentials (${response.status}): ${brevoMsg}`, {
        code: 'BREVO_AUTH_FAILED',
        status: 502,
        hint: 'Verify BREVO_API_KEY is a valid Brevo v3 API key (not an SMTP key) in Cloudflare Pages → Settings → Environment variables.',
        details: { brevoStatus: response.status, brevoCode: parsed?.code || null },
      });
    }

    if (lower.includes('sender') || lower.includes('not validated') || lower.includes('not verified')) {
      throw new MailTransportError(`Brevo rejected sender ${senderEmail}: ${brevoMsg}`, {
        code: 'BREVO_SENDER_UNVERIFIED',
        status: 502,
        hint: `Verify ${senderEmail} (or the dbuystore.com domain via SPF/DKIM) in Brevo → Senders, Domains & Dedicated IPs.`,
        details: { brevoStatus: response.status, sender: senderEmail },
      });
    }

    throw new MailTransportError(`Brevo API error (${response.status}): ${brevoMsg}`, {
      code: 'BREVO_HTTP_ERROR',
      status: 502,
      hint: 'Check your Brevo account status, sender verification for support@dbuystore.com, and BREVO_API_KEY secret.',
      details: { brevoStatus: response.status, brevoCode: parsed?.code || null },
    });
  }

  return {
    method: 'BrevoHTTPAPI',
    provider: 'brevo',
    host: 'api.brevo.com',
    port: 443,
    from: senderEmail,
    to: recipientList,
    messageId: typeof parsed?.messageId === 'string' ? parsed.messageId : undefined,
  };
}

async function sendRawSmtpOverSocket(options: {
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
  const connect = await loadCloudflareSocketsConnect();
  if (!connect) {
    throw new MailTransportError(
      'Direct TCP SMTP (cloudflare:sockets) is not supported in this Cloudflare Pages runtime.',
      {
        code: 'SMTP_SOCKET_UNSUPPORTED',
        status: 502,
        hint: 'Set BREVO_API_KEY in Cloudflare Pages Environment Variables to switch to Brevo HTTP API while keeping support@dbuystore.com as sender.',
      }
    );
  }

  const useImplicitTls = options.port === 465;
  let socket = connect(
    { hostname: options.host, port: options.port },
    { secureTransport: useImplicitTls ? 'on' : 'starttls', allowHalfOpen: false }
  );

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;

  const commandTimeoutMs = 8000;

  async function sendCommand(cmd: string, expectedCode?: number): Promise<string> {
    if (!writer || !reader) {
      throw new MailTransportError('SMTP socket stream unavailable', {
        code: 'SMTP_CONNECTION_FAILED',
        status: 502,
      });
    }
    await withTimeout(
      writer.write(encoder.encode(cmd + '\r\n')),
      commandTimeoutMs,
      `SMTP write timed out after ${commandTimeoutMs}ms`,
      'SMTP_TIMEOUT'
    );
    const response = await readSmtpResponse(reader, decoder, commandTimeoutMs);
    if (expectedCode) {
      const lines = response.split(/\r?\n/).filter(Boolean);
      const lastLine = lines[lines.length - 1] || '';
      if (!lastLine.startsWith(String(expectedCode))) {
        throw new Error(scrubSecret(`SMTP error (${expectedCode} expected): ${response.trim()}`, options.pass));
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
    if (socket.opened && typeof socket.opened.then === 'function') {
      await withTimeout(
        socket.opened,
        7000,
        `TCP connect to ${options.host}:${options.port} timed out after 7000ms`,
        'SMTP_TIMEOUT'
      );
    }

    writer = socket.writable.getWriter();
    reader = socket.readable.getReader();

    const greeting = await readSmtpResponse(reader, decoder, commandTimeoutMs);
    if (!greeting.startsWith('220')) {
      throw new Error(`Invalid SMTP greeting from ${options.host}: ${greeting.trim()}`);
    }

    await sendCommand('EHLO dbuystore.com', 250);

    if (!useImplicitTls) {
      await sendCommand('STARTTLS', 220);
      reader.releaseLock();
      writer.releaseLock();
      socket = socket.startTls();
      writer = socket.writable.getWriter();
      reader = socket.readable.getReader();
      await sendCommand('EHLO dbuystore.com', 250);
    }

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

    const mimeBody = dotStuffMimePayload([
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
    ].join('\r\n'));

    await sendCommand(`${mimeBody}\r\n.`, 250);
    try {
      await sendCommand('QUIT');
    } catch {}
  } finally {
    try {
      if (reader) await reader.cancel().catch(() => {});
    } catch {}
    try {
      if (reader) reader.releaseLock();
    } catch {}
    try {
      if (writer) await writer.close().catch(() => {});
    } catch {}
    try {
      if (socket && typeof socket.close === 'function') {
        await socket.close().catch(() => {});
      }
    } catch {}
  }
}

export async function sendZohoTransactionalEmail(
  env: ZohoSmtpEnv | undefined,
  params: SendZohoEmailParams
): Promise<SendEmailResult> {
  const recipientList = (Array.isArray(params.to) ? params.to : [params.to])
    .map(sanitizeEmailAddress)
    .filter((addr) => addr && addr.includes('@'));

  if (recipientList.length === 0) {
    throw new MailTransportError('At least one valid recipient email address is required.', {
      code: 'NO_VALID_RECIPIENT',
      status: 400,
    });
  }

  const preferred = params.preferredTransport || 'auto';
  const status = inspectZohoSmtpConfig(env);

  // 1. Prefer Brevo HTTP API when configured (or explicitly requested)
  if (preferred === 'brevo' || (preferred === 'auto' && status.brevoConfigured)) {
    return await sendViaBrevoHttpApi(env, params, recipientList);
  }

  // 2. Direct TCP SMTP fallback (dynamically imported cloudflare:sockets with strict timeouts)
  const { host, port, user, pass, fromName } = resolveZohoSmtpConfig(env);
  const senderName = stripCrlf(params.fromName || fromName) || DEFAULT_SENDER_NAME;
  const replyToEmail = params.replyTo ? sanitizeEmailAddress(params.replyTo) : user;
  const replyToName = stripCrlf(params.replyToName || senderName) || senderName;
  const subject = stripCrlf(params.subject);

  try {
    await sendRawSmtpOverSocket({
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
    return {
      method: port === 465 ? 'DirectSMTPS' : 'DirectSTARTTLS',
      provider: 'zoho-smtp',
      host,
      port,
      from: user,
      to: recipientList,
    };
  } catch (err: any) {
    if (err instanceof MailTransportError) {
      throw err;
    }
    throw new Error(scrubSecret(err instanceof Error ? err.message : String(err || 'SMTP send failed'), pass));
  }
}

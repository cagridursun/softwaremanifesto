import { createHash, randomBytes } from 'node:crypto';
import { isIPv6 } from 'node:net';
import { publicSiteUrl } from './settings';
import { db } from './db';
import { renewedSessionCookie } from './session';
import { type Locale, type Dictionary, b, isLocale, dictionary } from './i18n';

type ErrorCode = Exclude<keyof Dictionary['error'], `field${string}`>;
type FieldLabel = Extract<keyof Dictionary['error'], `field${string}`>;

/** Extra data returned with an error. `field` is the form field key, `label` the dictionary name of that field. */
export type ErrorExtra = { field?: string; label?: FieldLabel; n?: number; [key: string]: unknown };

/** An error returned to the client as a code and a localized message. The message is built from the dictionary in the request's locale. */
export class RequestError extends Error {
  constructor(
    public status: number,
    public code: ErrorCode,
    public extra: ErrorExtra = {},
  ) {
    super(errorMessage('tr', code, extra));
  }
}

export function errorMessage(locale: Locale, code: ErrorCode, extra: ErrorExtra = {}): string {
  const s = dictionary(locale).error;
  return b(s[code] ?? s.generic, { field: s[extra.label ?? 'fieldGeneric'], n: extra.n ?? '' });
}

/** Interface locale of the request: the client sends it in the X-Locale header; Turkish otherwise. */
export function requestLocale(request: Request): Locale {
  const value = request.headers.get('x-locale');
  return isLocale(value) ? value : 'tr';
}

const PRIVATE_HEADERS = {
  'Cache-Control': 'private, no-store, max-age=0',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Content-Type': 'application/json; charset=utf-8',
};

export function reply(data: unknown, status = 200, extraHeaders: Record<string, string> = {}, cookies: string[] = []): Response {
  const h = new Headers({ ...PRIVATE_HEADERS, ...extraHeaders });
  for (const cookie of cookies) h.append('Set-Cookie', cookie);
  return new Response(JSON.stringify(data), { status: status, headers: h });
}

/** State-changing requests are only accepted from the site's own pages. */
export function isSameOrigin(request: Request): boolean {
  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite && fetchSite !== 'same-origin') return false;
  const origin = request.headers.get('origin');
  if (!origin) return fetchSite === 'same-origin';
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const allowed = new Set<string>();
  const host = request.headers.get('host');
  if (host) allowed.add(host);
  const open = publicSiteUrl();
  if (open) allowed.add(new URL(open).host);
  return allowed.has(originHost);
}

/* ---------------------------- Rate limiting ---------------------------- */

type Bucket = { counter: number; expiresAt: number };
const globalStore = globalThis as unknown as { __slmBuckets?: Map<string, Bucket>; __slmSalt?: string; __slmSweep?: NodeJS.Timeout };
const buckets = (globalStore.__slmBuckets ??= new Map());
// A salt that changes on every process start: the network address is only used in memory, irreversibly.
const salt = (globalStore.__slmSalt ??= randomBytes(16).toString('hex'));
// Expired entries are removed every minute, so no address hash outlives its window even without traffic.
globalStore.__slmSweep ??= setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) if (bucket.expiresAt <= now) buckets.delete(key);
}, 60_000).unref();

/** An IPv6 customer usually controls a whole /64, so that prefix is what gets counted; IPv4 stays as it is. */
function networkOf(address: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1];
  if (!isIPv6(address)) return address;
  const [head, tail] = address.toLowerCase().split('::');
  const start = head ? head.split(':') : [];
  const end = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - start.length - end.length);
  return [...start, ...Array<string>(zeros).fill('0'), ...end].slice(0, 4).map((part) => part.replace(/^0+(?=.)/, '')).join(':');
}

/**
 * A short-lived key that tells clients apart for rate limiting: the session hash when there is a
 * session, otherwise a salted hash of the network address. It is never written to disk or to a log
 * and is never linked to signature records.
 */
export function clientKey(request: Request, sessionHash?: string | null): string {
  if (sessionHash) return `o:${sessionHash.slice(0, 24)}`;
  // Forwarded headers can be forged by any client; they are trusted only behind a proxy that replaces them.
  const trusted = process.env.TRUSTED_PROXY === 'on';
  // The last entry is the one our own proxy wrote; anything before it may come from the client.
  const forwarded = (request.headers.get('x-forwarded-for') ?? '').split(',').pop()?.trim();
  const address = (trusted && (forwarded || request.headers.get('x-real-ip'))) || 'local';
  return `a:${createHash('sha256').update(salt + networkOf(address)).digest('hex').slice(0, 24)}`;
}

export function rateLimit(key: string, limit: number, windowSeconds: number): boolean {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.expiresAt <= now) {
    buckets.set(key, { counter: 1, expiresAt: now + windowSeconds * 1000 });
    return true;
  }
  bucket.counter += 1;
  return bucket.counter <= limit;
}

export function enforceRateLimit(request: Request, name: string, limit: number, windowSeconds: number, sessionHash?: string | null): void {
  const key = `${name}:${clientKey(request, sessionHash)}`;
  if (!rateLimit(key, limit, windowSeconds)) {
    securityEvent('rate-limited');
    throw new RequestError(429, 'rate-limited');
  }
}

/** A security event without identifiers: only its kind and time are recorded, at most 60 an hour per kind so a flood cannot fill the disk. */
export function securityEvent(kind: string): void {
  if (!rateLimit(`event:${kind}`, 60, 3600)) return;
  try {
    db().prepare('INSERT INTO security_events (kind, time) VALUES (?, ?)').run(kind, new Date().toISOString());
  } catch {
    /* the request is rejected even if the security event cannot be written */
  }
}

/* ---------------------------- Request body ---------------------------- */

export const BODY_LIMIT = 16 * 1024;

export async function readBody(request: Request, limit = BODY_LIMIT): Promise<Record<string, unknown>> {
  const kind = request.headers.get('content-type') ?? '';
  if (!kind.toLowerCase().startsWith('application/json')) throw new RequestError(415, 'content-type');
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > limit) throw new RequestError(413, 'too-large');
  const reader = request.body?.getReader();
  if (!reader) return {};
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => {});
      throw new RequestError(413, 'too-large');
    }
    parts.push(value);
  }
  if (!total) return {};
  try {
    const data: unknown = JSON.parse(Buffer.concat(parts).toString('utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('not an object');
    return data as Record<string, unknown>;
  } catch {
    throw new RequestError(400, 'invalid-request');
  }
}

/* ---------------------------- Endpoint wrapper ---------------------------- */

type Handler<B> = (request: Request, context: B) => Promise<Response> | Response;

/** Shared protection: same-origin check and error replies. Form content and personal data are never logged. */
export function endpoint<B = unknown>(options: { mutates: boolean }, handler: Handler<B>): Handler<B> {
  const handle: Handler<B> = async (request, context) => {
    const locale = requestLocale(request);
    try {
      if (options.mutates && !isSameOrigin(request)) {
        securityEvent('cross-origin');
        throw new RequestError(403, 'cross-origin');
      }
      return await handler(request, context);
    } catch (error) {
      if (error instanceof RequestError) {
        const { label: _label, n: _n, ...extra } = error.extra;
        return reply({ ...extra, error: errorMessage(locale, error.code, error.extra), code: error.code }, error.status);
      }
      // Only the error type is logged; the message could contain fragments of raw input.
      console.error('[api] unexpected error:', error instanceof Error ? error.name : 'unknown');
      return reply({ error: errorMessage(locale, 'server'), code: 'server' }, 500);
    }
  };
  return async (request, context) => {
    const response = await handle(request, context);
    // A response that sets or clears the session itself is left alone.
    const renewed = response.headers.has('set-cookie') ? null : renewedSessionCookie(request);
    if (renewed) response.headers.append('Set-Cookie', renewed);
    return response;
  };
}

/* ---------------------------- Input validation ---------------------------- */

export function readText(value: unknown, field: { key: string; label: FieldLabel }, min: number, max: number, mandatory = true): string | null {
  const extra = { field: field.key, label: field.label };
  if (value === undefined || value === null || value === '') {
    if (mandatory) throw new RequestError(422, 'missing-field', extra);
    return null;
  }
  if (typeof value !== 'string') throw new RequestError(422, 'invalid-field', extra);
  // Control characters are stripped; the text is never rendered as HTML at any stage.
  const clean = value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    // Invisible characters and direction overrides could disguise text or disturb the page around it.
    .replace(/[\u200B\u2028\u2029\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!clean) {
    if (mandatory) throw new RequestError(422, 'missing-field', extra);
    return null;
  }
  const charLength = [...clean].length;
  if (charLength < min) throw new RequestError(422, 'too-short', { ...extra, n: min });
  if (charLength > max) throw new RequestError(422, 'too-long', { ...extra, n: max });
  return clean;
}

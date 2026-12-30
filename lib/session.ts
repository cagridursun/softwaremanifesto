import { createHash, randomBytes } from 'node:crypto';
import { db } from './db';
import { retentionPeriods } from './data-processing';
import { publicSiteUrl, siteMode } from './settings';

const COOKIE_NAME = 'slm_session';
const SECURE_COOKIE_NAME = '__Host-slm_session';

export function digest(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function isHttps(request: Request): boolean {
  // A live site has an HTTPS address, so its cookie is always Secure, even if the proxy forgets the header.
  if (siteMode() === 'live' && publicSiteUrl()) return true;
  const forwarded = request.headers.get('x-forwarded-proto');
  if (forwarded) return forwarded.split(',')[0].trim() === 'https';
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

function readCookies(request: Request): Map<string, string> {
  const result = new Map<string, string>();
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const rule = part.indexOf('=');
    if (rule > 0) result.set(part.slice(0, rule).trim(), part.slice(rule + 1).trim());
  }
  return result;
}

/** Tokens to renew, per request: filled on the first use of a session each day and read when the response is sent. */
const renewals = new WeakMap<Request, string>();

export type Session = { participantId: string; tokenHash: string };

/** Finds the session for the random token in the browser cookie. The server only stores a hash of the token. */
export function findSession(request: Request): Session | null {
  const cookies = readCookies(request);
  const token = cookies.get(SECURE_COOKIE_NAME) ?? cookies.get(COOKIE_NAME);
  if (!token || !/^[A-Za-z0-9_-]{40,64}$/.test(token)) return null;
  const tokenHash = digest(token);
  const row = db().prepare('SELECT participant_id, last_seen FROM sessions WHERE token_hash = ?').get(tokenHash) as
    | { participant_id: string; last_seen: string }
    | undefined;
  if (!row) return null;
  const today = new Date().toISOString();
  if (row.last_seen.slice(0, 10) !== today.slice(0, 10)) {
    db().prepare('UPDATE sessions SET last_seen = ? WHERE token_hash = ?').run(today, tokenHash);
    renewals.set(request, token);
  }
  return { participantId: row.participant_id, tokenHash };
}

/** Opens a new session and returns the token to send to the browser. */
export function createSession(participantId: string): string {
  const token = randomBytes(32).toString('base64url');
  const now = new Date().toISOString();
  db().prepare('INSERT INTO sessions (token_hash, participant_id, created, last_seen) VALUES (?, ?, ?, ?)').run(digest(token), participantId, now, now);
  return token;
}

function maxAgeSeconds(): number {
  const days = retentionPeriods()?.session ?? 180;
  return Math.min(days, 400) * 24 * 60 * 60;
}

/** HttpOnly + SameSite=Lax; over HTTPS also Secure with the __Host- prefix. */
export function sessionCookie(request: Request, token: string): string {
  const secure = isHttps(request);
  const name = secure ? SECURE_COOKIE_NAME : COOKIE_NAME;
  return `${name}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds()}${secure ? '; Secure' : ''}`;
}

/** The cookie lifetime counts from the last use: at most once a day an existing session gets the same token with a new expiry date. */
export function renewedSessionCookie(request: Request): string | null {
  const token = renewals.get(request);
  return token ? sessionCookie(request, token) : null;
}

export function clearCookies(request: Request): string[] {
  const secure = isHttps(request);
  const result = [`${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`];
  if (secure) result.push(`${SECURE_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Secure`);
  return result;
}

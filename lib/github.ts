import { createSign } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { currentDraft, draftText } from './content';
import { dataProcessingState } from './data-processing';
import { db } from './db';
import { type Locale, DEFAULT_LOCALE, b, dictionary, displayVersion, isLocale } from './i18n';
import type { SuggestionKind } from './participation';
import { configDir, publicSiteHost, repositoryUrl } from './settings';

/*
 * Suggestions as public GitHub issues.
 *
 * Switched on with purposes.suggestion.publishToGitHub in the data processing configuration, because the
 * notice and the consent text must say so first. Only a suggestion recorded while the switch is on carries a
 * github_ref, and only those are ever published: older ones were given for the editor alone.
 *
 * The issues are opened by a GitHub App ("…[bot]"), so nobody's account appears as the author. Nothing that
 * points to the participant leaves the server: the hidden reference in the issue is a random value of its own.
 */

type Credentials = { appId: string; installationId: string; privateKey: string };
type Target = { credentials: Credentials; owner: string; name: string; url: string };

const API = () => (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, '');
const TIMEOUT_MS = 8_000;
/** New issues per hour. The rest waits, so a flood never reaches the repository at once. */
const HOURLY_LIMIT = 30;
/** Another worker may be publishing the same suggestion right now; after this long it is taken over. */
const CLAIM_MS = 2 * 60_000;
/** An issue whose creation was cut off is looked up by its reference for this long after a withdrawal. */
const LOOKUP_MS = 60 * 60_000;
export const ISSUE_LABELS = ['suggestion', 'from-site'];

export function gitHubCredentials(): Credentials | null {
  try {
    const raw = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ path.join(configDir(), 'github-app.json'), 'utf8')) as Record<string, unknown>;
    const credentials = { appId: String(raw.appId ?? ''), installationId: String(raw.installationId ?? ''), privateKey: String(raw.privateKey ?? '') };
    return /^\d+$/.test(credentials.appId) && /^\d+$/.test(credentials.installationId) && credentials.privateKey.includes('PRIVATE KEY') ? credentials : null;
  } catch {
    return null;
  }
}

function target(): Target | null {
  const url = repositoryUrl();
  const credentials = gitHubCredentials();
  if (!url || !credentials) return null;
  const [owner, name] = new URL(url).pathname.slice(1).split('/');
  return { credentials, owner, name, url };
}

/** Are new suggestions published? Decides both what the pages say and what is stored with a new suggestion. */
export function suggestionsPublished(): boolean {
  const purpose = dataProcessingState().config?.purposes.suggestion;
  return !!purpose?.enabled && purpose.publishToGitHub === true;
}

/* ------------------------------------------------------------------ */
/* API                                                                  */
/* ------------------------------------------------------------------ */

class GitHubError extends Error {
  constructor(readonly status: number) {
    // The reply may quote the text that was sent, so it is never kept or logged.
    super(`GitHub replied ${status}`);
  }
}

function appToken({ appId, privateKey }: Credentials): string {
  const now = Math.floor(Date.now() / 1000);
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const content = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iat: now - 60, exp: now + 540, iss: appId })}`;
  return `${content}.${createSign('RSA-SHA256').update(content).sign(privateKey, 'base64url')}`;
}

async function send(method: string, address: string, token: string, body?: object): Promise<{ status: number; data: any }> {
  const reply = await fetch(`${API()}${address}`, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'manifesto-site',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await reply.text();
  if (!reply.ok) throw new GitHubError(reply.status);
  return { status: reply.status, data: text ? JSON.parse(text) : null };
}

type Store = { token?: { value: string; key: string; expires: number }; running?: Promise<void> };
/** Route handlers and the timer are bundled apart; the global object is what they share. */
const store = ((globalThis as unknown as { __slmGitHub?: Store }).__slmGitHub ??= {});

async function call(to: Target, method: string, address: string, body?: object): Promise<{ status: number; data: any }> {
  const key = `${to.credentials.appId}:${to.credentials.installationId}`;
  if (!store.token || store.token.key !== key || store.token.expires < Date.now() + 60_000) {
    const { data } = await send('POST', `/app/installations/${to.credentials.installationId}/access_tokens`, appToken(to.credentials), {
      repositories: [to.name],
      permissions: { issues: 'write' },
    });
    store.token = { value: data.token, key, expires: Date.parse(data.expires_at) };
  }
  try {
    return await send(method, address, store.token.value, body);
  } catch (error) {
    if (error instanceof GitHubError && error.status === 401) store.token = undefined;
    throw error;
  }
}

/* ------------------------------------------------------------------ */
/* Text of an issue                                                     */
/* ------------------------------------------------------------------ */

/** Keeps GitHub from turning text into mentions, references and links. The added character is invisible. */
function inert(text: string): string {
  return text
    .replace(/[@#]/g, '$&\u200B')
    .replace(/:\/\//g, ':\u200B//')
    .replace(/\bwww\./gi, 'www\u200B.')
    .replace(/\b(GH)-(?=\d)/gi, '$1\u200B-');
}

/** A visitor's text as a quote: shown exactly as written, never read as Markdown, HTML or a formula (GitHub's own advice for "$" is the span). */
function quote(text: string): string {
  return text
    .split('\n')
    .map((line) => `> ${inert(line.trim()).replace(/[!-/:-@[-`{-~]/g, (c) => (c === '$' ? '<span>$</span>' : `\\${c}`))}`.trimEnd())
    .join('\n');
}

const marker = (ref: string) => `<!-- form:${ref} -->`;

export type PublishableSuggestion = {
  ref: string;
  kind: SuggestionKind;
  principle: string | null;
  version: string;
  title: string | null;
  text: string;
  rationale: string | null;
  locale: string;
};

export function issueContent(g: PublishableSuggestion): { title: string; body: string } {
  const locale: Locale = isLocale(g.locale) ? g.locale : DEFAULT_LOCALE;
  const s = dictionary(locale).suggestion;
  const principle = g.principle ? draftText(currentDraft(), locale).manifesto.principles.find((p) => p.id === g.principle) : undefined;
  const subject = principle ? `${principle.no}. ${principle.title}` : g.kind === 'new-principle' ? s.newPrinciple : s.feedback;
  const start = (g.title ?? g.text).replace(/\s+/g, ' ');
  const short = [...start].length > 80 ? `${[...start].slice(0, 79).join('').trimEnd()}…` : start;
  const label = g.kind === 'feedback' ? s.textFeedback : g.kind === 'new-principle' ? s.textNew : s.textImprove;
  const parts = [
    ...(g.title ? [`### ${s.title}`, quote(g.title)] : []),
    ...(principle ? [`### ${s.relatedPrinciple}`, `${principle.no}\\. ${principle.title}`] : []),
    `### ${label}`,
    quote(g.text),
    ...(g.rationale ? [`### ${s.rationale}`, quote(g.rationale)] : []),
    '---',
    b(s.issueFooter, { site: publicSiteHost() ?? '', version: displayVersion(g.version) }),
    marker(g.ref),
  ];
  return { title: `${subject}: ${inert(short)}`, body: parts.join('\n\n') };
}

/* ------------------------------------------------------------------ */
/* Publishing and removing                                              */
/* ------------------------------------------------------------------ */

type Issue = { number: number; node_id: string; html_url: string; body?: string | null };

/** Finds an issue whose number never reached us because the connection broke while it was being created. */
async function findIssue(to: Target, ref: string): Promise<Issue | null> {
  const { data } = await call(to, 'GET', `/repos/${to.owner}/${to.name}/issues?labels=from-site&state=all&sort=created&direction=desc&per_page=100`);
  return (data as Issue[]).find((issue) => issue.body?.includes(marker(ref))) ?? null;
}

type PendingRow = PublishableSuggestion & { id: string; tried: string | null };

async function publish(to: Target, row: PendingRow): Promise<void> {
  const now = new Date().toISOString();
  const claimed = db()
    .prepare('UPDATE suggestions SET github_tried = ? WHERE id = ? AND github_issue IS NULL AND (github_tried IS NULL OR github_tried < ?)')
    .run(now, row.id, new Date(Date.now() - CLAIM_MS).toISOString());
  if (!Number(claimed.changes)) return;
  let issue: Issue | null;
  try {
    issue = row.tried ? await findIssue(to, row.ref) : null;
    issue ??= (await call(to, 'POST', `/repos/${to.owner}/${to.name}/issues`, { ...issueContent(row), labels: ISSUE_LABELS })).data as Issue;
  } catch (error) {
    // Free for the next run, but still marked as tried: the issue may exist although no reply arrived.
    db().prepare('UPDATE suggestions SET github_tried = ? WHERE id = ?').run(new Date(0).toISOString(), row.id);
    throw error;
  }
  const saved = db()
    .prepare('UPDATE suggestions SET github_issue = ?, github_node = ?, github_url = ? WHERE id = ?')
    .run(issue.number, issue.node_id, `${to.url}/issues/${issue.number}`, row.id);
  if (Number(saved.changes)) return;
  // Withdrawn while the issue was being created.
  db()
    .prepare('INSERT INTO github_removals (ref, issue, node, created) VALUES (?, ?, ?, ?) ON CONFLICT (ref) DO UPDATE SET issue = excluded.issue, node = excluded.node')
    .run(row.ref, issue.number, issue.node_id, now);
}

type RemovalRow = { ref: string; issue: number | null; node: string | null; created: string; blanked: string | null };

/** Deletes an issue. Where GitHub does not let the app delete, the text is taken out at once and the row stays until the owner has deleted the issue. */
async function remove(to: Target, row: RemovalRow): Promise<void> {
  const done = () => db().prepare('DELETE FROM github_removals WHERE ref = ?').run(row.ref);
  let { issue, node } = row;
  if (issue === null || node === null) {
    const found = await findIssue(to, row.ref);
    if (!found) {
      if (Date.parse(row.created) < Date.now() - LOOKUP_MS) done();
      return;
    }
    issue = found.number;
    node = found.node_id;
    db().prepare('UPDATE github_removals SET issue = ?, node = ? WHERE ref = ?').run(issue, node, row.ref);
  }
  const address = `/repos/${to.owner}/${to.name}/issues/${issue}`;
  try {
    await call(to, 'GET', address);
  } catch (error) {
    if (error instanceof GitHubError && (error.status === 404 || error.status === 410)) return void done();
    throw error;
  }
  if (row.blanked) return;
  const { data } = await call(to, 'POST', '/graphql', { query: 'mutation($id: ID!) { deleteIssue(input: { issueId: $id }) { clientMutationId } }', variables: { id: node } });
  if (!data?.errors?.length) return void done();
  await call(to, 'PATCH', address, { title: 'Withdrawn / Geri çekildi', body: '', state: 'closed', state_reason: 'not_planned' });
  db().prepare('UPDATE github_removals SET blanked = ? WHERE ref = ?').run(new Date().toISOString(), row.ref);
}

async function work(): Promise<void> {
  const to = target();
  if (!to) return;
  /** False when going on makes no sense: no connection, no permission, a limit or an outage. */
  const attempt = async (body: () => Promise<void>): Promise<boolean> => {
    try {
      await body();
      return true;
    } catch (error) {
      console.error(`GitHub issues: ${error instanceof GitHubError ? error.message : 'no connection'}; trying again later`);
      return error instanceof GitHubError && [404, 410, 422].includes(error.status);
    }
  };
  // Withdrawals first, and also when publishing has been switched off since.
  for (const row of db().prepare('SELECT ref, issue, node, created, blanked FROM github_removals ORDER BY created').all() as RemovalRow[]) {
    if (!(await attempt(() => remove(to, row)))) break;
  }
  if (!suggestionsPublished()) return;
  const recent = (db().prepare('SELECT COUNT(*) AS n FROM suggestions WHERE github_issue IS NOT NULL AND github_tried > ?').get(new Date(Date.now() - 3_600_000).toISOString()) as { n: number }).n;
  const waiting = db()
    .prepare(
      `SELECT id, github_ref AS ref, github_tried AS tried, kind, principle_id AS principle, version_id AS version, title, text, rationale, locale
       FROM suggestions WHERE github_ref IS NOT NULL AND github_issue IS NULL ORDER BY created LIMIT ?`,
    )
    .all(Math.max(0, HOURLY_LIMIT - recent)) as PendingRow[];
  for (const row of waiting) if (!(await attempt(() => publish(to, row)))) break;
}

/** Brings the repository in line with the database. One run at a time; a call during a run waits for it and then runs again. */
export async function syncGitHub(): Promise<void> {
  while (store.running) await store.running;
  store.running = work()
    .catch(() => console.error('GitHub issues: the synchronisation failed'))
    .finally(() => {
      store.running = undefined;
    });
  await store.running;
}

/** Waits for the synchronisation, but never keeps a visitor waiting for GitHub. */
export async function syncGitHubBriefly(ms = 6_000): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([syncGitHub(), new Promise<void>((resolve) => (timer = setTimeout(resolve, ms)))]);
  clearTimeout(timer);
}

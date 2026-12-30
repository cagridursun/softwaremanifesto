import { randomBytes, randomInt } from 'node:crypto';
import { checkpoint, transaction, tombstoneLog, db } from './db';
import { RequestError } from './security';
import { type Session, createSession, digest } from './session';
import type { Locale } from './i18n/locales';
import type { ReportReason } from './comment-validation';
import { type Purpose, type DataProcessingConfig, type RetentionPeriods, PURPOSES } from './data-processing';

/* ------------------------------------------------------------------ */
/* Identity and recovery code                                          */
/* ------------------------------------------------------------------ */

const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32
const CODE_LENGTH = 25; // 25 × 5 bit = 125 bit entropi

/** 128 random bits. The first character is a letter or a digit, so an id never looks like a command line option. */
export function randomId(): string {
  for (;;) {
    const id = randomBytes(16).toString('base64url');
    if (/^[A-Za-z0-9]/.test(id)) return id;
  }
}

/** Ids of suggestions and comments as they arrive from a client. Older ids may start with "-" or "_". */
export function isRecordId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
}

function generateRecoveryCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i += 1) code += CODE_ALPHABET[randomInt(32)];
  return code;
}

export function formatRecoveryCode(code: string): string {
  return code.match(/.{1,5}/g)?.join('-') ?? code;
}

export function normalizeRecoveryCode(input: string): string | null {
  const code = input
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  if (code.length !== CODE_LENGTH || [...code].some((h) => !CODE_ALPHABET.includes(h))) return null;
  return code;
}

function recoveryHash(code: string): string {
  return digest(`recovery:${code}`);
}

export type ParticipantContext = { participantId: string; newToken: string | null; recoveryCode: string | null };

/**
 * Returns the participant of the current session; without one it creates, on first participation,
 * a random browser ID and a recovery code that is shown once. Only a hash of the code is stored.
 */
export function ensureParticipant(session: Session | null): ParticipantContext {
  if (session) return { participantId: session.participantId, newToken: null, recoveryCode: null };
  const id = randomId();
  const code = generateRecoveryCode();
  db().prepare('INSERT INTO participants (id, recovery_hash, created) VALUES (?, ?, ?)').run(id, recoveryHash(code), new Date().toISOString());
  return { participantId: id, newToken: createSession(id), recoveryCode: formatRecoveryCode(code) };
}

export function openSessionWithRecovery(input: string): string | null {
  const code = normalizeRecoveryCode(input);
  if (!code) return null;
  const row = db().prepare('SELECT id FROM participants WHERE recovery_hash = ?').get(recoveryHash(code)) as { id: string } | undefined;
  if (!row) return null;
  return createSession(row.id);
}

export function rotateRecoveryCode(participantId: string): string {
  const code = generateRecoveryCode();
  db().prepare('UPDATE participants SET recovery_hash = ? WHERE id = ?').run(recoveryHash(code), participantId);
  return formatRecoveryCode(code);
}

/* ------------------------------------------------------------------ */
/* Tombstone log                                                       */
/* ------------------------------------------------------------------ */

function addTombstone(kind: string, id: string): void {
  tombstoneLog()
    .prepare('INSERT OR IGNORE INTO tombstones (id_hash, kind, time) VALUES (?, ?, ?)')
    .run(digest(`${kind}:${id}`), kind, new Date().toISOString());
}

function removeTombstone(kind: string, id: string): void {
  tombstoneLog().prepare('DELETE FROM tombstones WHERE id_hash = ?').run(digest(`${kind}:${id}`));
}

/** If a participant has no records left, also deletes the browser ID, its sessions and consent records. */
export function deleteParticipantIfEmpty(participantId: string): boolean {
  const rest = db()
    .prepare(
      `SELECT (SELECT COUNT(*) FROM signatures WHERE participant_id = :k) + (SELECT COUNT(*) FROM reactions WHERE participant_id = :k) + (SELECT COUNT(*) FROM suggestions WHERE participant_id = :k) + (SELECT COUNT(*) FROM comments WHERE participant_id = :k) AS total`,
    )
    .get({ k: participantId }) as { total: number };
  if (rest.total > 0) return false;
  deleteParticipant(participantId);
  return true;
}

export function deleteParticipant(participantId: string): void {
  // Foreign keys are ON DELETE CASCADE: signatures, reactions, suggestions, consents and sessions go with it.
  db().prepare('DELETE FROM participants WHERE id = ?').run(participantId);
  addTombstone('participant', participantId);
}

/* ------------------------------------------------------------------ */
/* Consent                                                             */
/* ------------------------------------------------------------------ */

/**
 * When a purpose relies on explicit consent, looks for a recorded consent for that purpose and text
 * version, or for a separate choice given in this request. The record keeps purpose, text version and time.
 */
export function verifyConsent(participantId: string, purpose: Purpose, config: DataProcessingConfig, incoming: unknown, locale: Locale = 'tr'): void {
  const purposeConfig = config.purposes[purpose];
  if (purposeConfig.legalBasis !== 'explicit-consent') return;
  const recorded = db()
    .prepare('SELECT 1 AS found FROM consents WHERE participant_id = ? AND purpose = ? AND text_version = ?')
    .get(participantId, purpose, purposeConfig.consentTextVersion);
  if (recorded) return;
  const declared = incoming && typeof incoming === 'object' ? (incoming as { textVersion?: unknown }).textVersion : null;
  if (declared !== purposeConfig.consentTextVersion) {
    throw new RequestError(422, 'consent-required', { field: 'consent', purpose });
  }
  db()
    .prepare('INSERT OR IGNORE INTO consents (participant_id, purpose, text_version, notice_version, granted, locale) VALUES (?, ?, ?, ?, ?, ?)')
    .run(participantId, purpose, purposeConfig.consentTextVersion, config.noticeVersion, new Date().toISOString(), locale);
}

const PURPOSE_TABLES: Record<Purpose, string> = { signature: 'signatures', reaction: 'reactions', suggestion: 'suggestions', comment: 'comments' };

/**
 * Consent ends with the last record it was given for: the consent row of the purpose is deleted and the
 * choice is asked again next time. Returns the purpose when a consent was withdrawn, otherwise null.
 */
export function withdrawConsentIfUnused(participantId: string, purpose: Purpose): Purpose | null {
  const result = db()
    .prepare(`DELETE FROM consents WHERE participant_id = :k AND purpose = :p AND NOT EXISTS (SELECT 1 FROM ${PURPOSE_TABLES[purpose]} WHERE participant_id = :k)`)
    .run({ k: participantId, p: purpose });
  return Number(result.changes) > 0 ? purpose : null;
}

function unusedConsents(remove: boolean): number {
  let total = 0;
  for (const purpose of PURPOSES) {
    const condition = `purpose = ? AND NOT EXISTS (SELECT 1 FROM ${PURPOSE_TABLES[purpose]} r WHERE r.participant_id = consents.participant_id)`;
    total += (db().prepare(`SELECT COUNT(*) AS n FROM consents WHERE ${condition}`).get(purpose) as { n: number }).n;
    if (remove) db().prepare(`DELETE FROM consents WHERE ${condition}`).run(purpose);
  }
  return total;
}

/* ------------------------------------------------------------------ */
/* Signatures                                                          */
/* ------------------------------------------------------------------ */

export function signatureCount(versionId: string): number {
  return (db().prepare('SELECT COUNT(*) AS n FROM signatures WHERE version_id = ?').get(versionId) as { n: number }).n;
}

/** The same browser ID signs a version once; a repeated request does not create a new record. */
/** contentHash: hash of the text that was read, in the locale it was read in. */
export function sign(participantId: string, versionId: string, contentHash: string, noticeVersion: string, locale: Locale = 'tr'): boolean {
  const result = db()
    .prepare(
      `INSERT INTO signatures (id, participant_id, version_id, content_hash, notice_version, created, locale)
       VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (participant_id, version_id) DO NOTHING`,
    )
    .run(randomId(), participantId, versionId, contentHash, noticeVersion, new Date().toISOString(), locale);
  return Number(result.changes) > 0;
}

export function withdrawSignature(participantId: string, versionId: string): boolean {
  const row = db().prepare('SELECT id FROM signatures WHERE participant_id = ? AND version_id = ?').get(participantId, versionId) as { id: string } | undefined;
  if (!row) return false;
  db().prepare('DELETE FROM signatures WHERE id = ?').run(row.id);
  addTombstone('signature', row.id);
  return true;
}

/* ------------------------------------------------------------------ */
/* Reactions (support for a principle or the draft) — not signatures   */
/* ------------------------------------------------------------------ */

export function reactionCounts(): Record<string, number> {
  const lines = db().prepare('SELECT target, COUNT(*) AS n FROM reactions GROUP BY target').all() as { target: string; n: number }[];
  return Object.fromEntries(lines.map((s) => [s.target, s.n]));
}

export function reactionCount(target: string): number {
  return (db().prepare('SELECT COUNT(*) AS n FROM reactions WHERE target = ?').get(target) as { n: number }).n;
}

export function addReaction(participantId: string, target: string, noticeVersion: string): void {
  db()
    .prepare('INSERT INTO reactions (participant_id, target, notice_version, created) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING')
    .run(participantId, target, noticeVersion, new Date().toISOString());
  // Giving support again after undoing it: the old deletion mark must not remove the new record after a restore.
  removeTombstone('reaction', `${participantId}:${target}`);
}

export function removeReaction(participantId: string, target: string): boolean {
  const result = db().prepare('DELETE FROM reactions WHERE participant_id = ? AND target = ?').run(participantId, target);
  if (Number(result.changes) > 0) {
    addTombstone('reaction', `${participantId}:${target}`);
    return true;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Comments on a principle (public, anonymous)                          */
/* ------------------------------------------------------------------ */

/** What the public sees; `created` is a date (YYYY-MM-DD). The author is never part of it; a browser learns which comments are its own from /api/status. */
export type PublicComment = { id: string; text: string; created: string; locale: string };

type CommentRow = { id: string; text: string; created: string; locale: string };

function toPublicComment(row: CommentRow): PublicComment {
  return { id: row.id, text: row.text, created: row.created.slice(0, 10), locale: row.locale };
}

export function commentCount(target: string): number {
  return (db().prepare('SELECT COUNT(*) AS n FROM comments WHERE target = ? AND hidden_at IS NULL').get(target) as { n: number }).n;
}

export function commentCounts(): Record<string, number> {
  const lines = db().prepare('SELECT target, COUNT(*) AS n FROM comments WHERE hidden_at IS NULL GROUP BY target').all() as { target: string; n: number }[];
  return Object.fromEntries(lines.map((l) => [l.target, l.n]));
}

/** Newest first, without the ones the editor has hidden. `limit` null returns every comment. */
export function listComments(target: string, limit: number | null): PublicComment[] {
  const query = `SELECT id, text, created, locale FROM comments WHERE target = ? AND hidden_at IS NULL ORDER BY created DESC, rowid DESC${limit === null ? '' : ' LIMIT ?'}`;
  const rows = (limit === null ? db().prepare(query).all(target) : db().prepare(query).all(target, limit)) as CommentRow[];
  return rows.map(toPublicComment);
}

/** The same browser ID posting identical text on the same target twice does not create a second comment. `hidden` tells the author that the editor has hidden that comment. */
export function addComment(participantId: string, target: string, text: string, noticeVersion: string, locale: Locale = 'tr'): { comment: PublicComment; isNew: boolean; hidden: boolean } {
  const content = digest(`comment:${target}:${text}`);
  const existing = db().prepare('SELECT id, text, created, locale, hidden_at FROM comments WHERE participant_id = ? AND target = ? AND content_hash = ?').get(participantId, target, content) as
    | (CommentRow & { hidden_at: string | null })
    | undefined;
  if (existing) return { comment: toPublicComment(existing), isNew: false, hidden: existing.hidden_at !== null };
  const id = randomId();
  const now = new Date().toISOString();
  db()
    .prepare('INSERT INTO comments (id, participant_id, target, text, content_hash, notice_version, created, locale) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, participantId, target, text, content, noticeVersion, now, locale);
  return { comment: toPublicComment({ id, text, created: now, locale }), isNew: true, hidden: false };
}

export function removeComment(participantId: string, id: string): string | null {
  const row = db().prepare('SELECT target FROM comments WHERE id = ? AND participant_id = ?').get(id, participantId) as { target: string } | undefined;
  if (!row) return null;
  db().prepare('DELETE FROM comments WHERE id = ?').run(id);
  addTombstone('comment', id);
  return row.target;
}

/* ------------------------------------------------------------------ */
/* Reports about a comment                                             */
/* ------------------------------------------------------------------ */

const REPORT_NOTES_KEPT = 20;

/**
 * Adds a report to the open record of this comment and reason. Nothing about the reporter is stored.
 * An unknown or already hidden comment is ignored silently, so the caller learns nothing about it.
 */
export function reportComment(commentId: string, reason: ReportReason, note: string | null): void {
  if (!db().prepare('SELECT 1 AS found FROM comments WHERE id = ? AND hidden_at IS NULL').get(commentId)) return;
  const now = new Date().toISOString();
  const open = db().prepare('SELECT id, notes FROM comment_reports WHERE comment_id = ? AND reason = ? AND decision IS NULL').get(commentId, reason) as { id: number; notes: string } | undefined;
  if (!open) {
    db().prepare('INSERT INTO comment_reports (comment_id, reason, notes, created, updated) VALUES (?, ?, ?, ?, ?)').run(commentId, reason, JSON.stringify(note ? [note] : []), now, now);
    return;
  }
  const notes = JSON.parse(open.notes) as string[];
  if (note && notes.length < REPORT_NOTES_KEPT && !notes.includes(note)) notes.push(note);
  db().prepare('UPDATE comment_reports SET count = count + 1, notes = ?, updated = ? WHERE id = ?').run(JSON.stringify(notes), now, open.id);
}

type ReportDecision = 'kept' | 'hidden' | 'deleted';

function decideReports(commentId: string, decision: ReportDecision): number {
  const result = db().prepare('UPDATE comment_reports SET decision = ?, decided = ? WHERE comment_id = ? AND decision IS NULL').run(decision, new Date().toISOString(), commentId);
  return Number(result.changes);
}

/* ------------------------------------------------------------------ */
/* Suggestions and feedback                                            */
/* ------------------------------------------------------------------ */

export type SuggestionKind = 'new-principle' | 'improve-principle' | 'feedback';
export type SuggestionStatus = 'under-review' | 'in-consideration' | 'accepted' | 'not-included';
export const SUGGESTION_STATUSES: SuggestionStatus[] = ['under-review', 'in-consideration', 'accepted', 'not-included'];

export type SuggestionInput = {
  kind: SuggestionKind;
  principleId: string | null;
  versionId: string;
  title: string | null;
  text: string;
  rationale: string | null;
};

export type SuggestionRecord = {
  id: string;
  kind: SuggestionKind;
  principle: string | null;
  version: string;
  title: string | null;
  text: string;
  rationale: string | null;
  status: SuggestionStatus;
  editorNote: string | null;
  implementedIn: string | null;
  created: string;
  updated: string;
  /** Interface locale the suggestion was submitted in. */
  locale: string;
  /** 1 when it was given for publication on GitHub; issueUrl is null until the issue exists. */
  published: 0 | 1;
  issueUrl: string | null;
};

const SUGGESTION_COLUMNS = `id, kind, principle_id AS principle, version_id AS version, title, text, rationale, status,
  editor_note AS editorNote, implemented_in AS implementedIn, created, updated, locale,
  github_ref IS NOT NULL AS published, github_url AS issueUrl`;

function suggestionDigest(g: SuggestionInput): string {
  return digest([g.kind, g.versionId ?? '', g.principleId ?? '', g.title ?? '', g.text, g.rationale ?? ''].join('␟'));
}

/** A repeated idempotency key or identical content does not create a second record. "publish" marks it for a public GitHub issue. */
export function addSuggestion(participantId: string, g: SuggestionInput, idempotencyKey: string, noticeVersion: string, locale: Locale = 'tr', publish = false): { suggestion: SuggestionRecord; isNew: boolean } {
  const content = suggestionDigest(g);
  const existing = db()
    .prepare(`SELECT ${SUGGESTION_COLUMNS} FROM suggestions WHERE participant_id = ? AND (idempotency_key = ? OR content_hash = ?)`)
    .get(participantId, idempotencyKey, content) as SuggestionRecord | undefined;
  if (existing) return { suggestion: existing, isNew: false };
  const id = randomId();
  const now = new Date().toISOString();
  db()
    .prepare(
      `INSERT INTO suggestions (id, participant_id, kind, principle_id, version_id, title, text, rationale, idempotency_key, content_hash, notice_version, created, updated, locale, github_ref)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, participantId, g.kind, g.principleId, g.versionId, g.title, g.text, g.rationale, idempotencyKey, content, noticeVersion, now, now, locale, publish ? randomId() : null);
  return { suggestion: getSuggestion(participantId, id)!, isNew: true };
}

/** Tells whether an idempotency key belongs to another browser ID (cookie-less double click) without leaking content. */
export function isIdempotencyKeyUsed(idempotencyKey: string): boolean {
  return Boolean(db().prepare('SELECT 1 AS found FROM suggestions WHERE idempotency_key = ?').get(idempotencyKey));
}

export function getSuggestion(participantId: string, id: string): SuggestionRecord | null {
  return (db().prepare(`SELECT ${SUGGESTION_COLUMNS} FROM suggestions WHERE id = ? AND participant_id = ?`).get(id, participantId) as SuggestionRecord | undefined) ?? null;
}

/** Right to rectification: the author can correct the text before the review starts. An issue keeps a public edit history, so a published one is withdrawn and sent again. */
export function editSuggestion(participantId: string, id: string, fields: { title: string | null; text: string; rationale: string | null }): SuggestionRecord | null {
  const existing = getSuggestion(participantId, id);
  if (!existing) return null;
  if (existing.published) throw new RequestError(409, 'publishedNotEditable');
  if (existing.status !== 'under-review') {
    throw new RequestError(409, 'notEditable');
  }
  const content = suggestionDigest({ kind: existing.kind, principleId: existing.principle, versionId: existing.version, ...fields });
  if (db().prepare('SELECT 1 AS found FROM suggestions WHERE participant_id = ? AND content_hash = ? AND id <> ?').get(participantId, content, id)) {
    throw new RequestError(409, 'duplicate');
  }
  db()
    .prepare('UPDATE suggestions SET title = ?, text = ?, rationale = ?, content_hash = ?, updated = ? WHERE id = ? AND participant_id = ?')
    .run(fields.title, fields.text, fields.rationale, content, new Date().toISOString(), id, participantId);
  return getSuggestion(participantId, id);
}

export function withdrawSuggestion(participantId: string, id: string): boolean {
  const result = db().prepare('DELETE FROM suggestions WHERE id = ? AND participant_id = ?').run(id, participantId);
  if (Number(result.changes) > 0) {
    addTombstone('suggestion', id);
    return true;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* A person's own records                                              */
/* ------------------------------------------------------------------ */

export type PersonalRecords = {
  created: string;
  signatures: { version: string; contentHash: string; date: string; noticeVersion: string; locale: string }[];
  reactions: { target: string; date: string; noticeVersion: string }[];
  suggestions: SuggestionRecord[];
  /** hiddenAt is set when the editor has hidden the comment; hiddenReason says why and hiddenNote is the editor's short explanation. */
  comments: { id: string; target: string; text: string; created: string; locale: string; hiddenAt: string | null; hiddenReason: ReportReason | null; hiddenNote: string | null }[];
  consents: { purpose: string; textVersion: string; noticeVersion: string; granted: string; locale: string }[];
  sessionCount: number;
};

export function myRecords(participantId: string): PersonalRecords | null {
  const k = db().prepare('SELECT created FROM participants WHERE id = ?').get(participantId) as { created: string } | undefined;
  if (!k) return null;
  const plain = <T>(lines: unknown[]): T[] => lines.map((s) => ({ ...(s as object) })) as T[];
  return {
    created: k.created,
    signatures: plain(
      db()
        .prepare('SELECT version_id AS version, content_hash AS contentHash, created AS date, notice_version AS noticeVersion, locale FROM signatures WHERE participant_id = ? ORDER BY created DESC')
        .all(participantId),
    ),
    reactions: plain(
      db().prepare('SELECT target, created AS date, notice_version AS noticeVersion FROM reactions WHERE participant_id = ? ORDER BY created DESC').all(participantId),
    ),
    suggestions: plain(db().prepare(`SELECT ${SUGGESTION_COLUMNS} FROM suggestions WHERE participant_id = ? ORDER BY created DESC`).all(participantId)),
    comments: plain(
      db()
        .prepare('SELECT id, target, text, created, locale, hidden_at AS hiddenAt, hidden_reason AS hiddenReason, hidden_note AS hiddenNote FROM comments WHERE participant_id = ? ORDER BY created DESC')
        .all(participantId),
    ),
    consents: plain(
      db()
        .prepare('SELECT purpose, text_version AS textVersion, notice_version AS noticeVersion, granted, locale FROM consents WHERE participant_id = ? ORDER BY granted DESC')
        .all(participantId),
    ),
    sessionCount: (db().prepare('SELECT COUNT(*) AS n FROM sessions WHERE participant_id = ?').get(participantId) as { n: number }).n,
  };
}

/* ------------------------------------------------------------------ */
/* Editor operations (used by the local CLI only)                      */
/* ------------------------------------------------------------------ */

export type EditorSuggestion = SuggestionRecord;

export function editorSuggestions(status?: SuggestionStatus): EditorSuggestion[] {
  const query = `SELECT ${SUGGESTION_COLUMNS} FROM suggestions ${status ? 'WHERE status = ?' : ''} ORDER BY created ASC`;
  const lines = status ? db().prepare(query).all(status) : db().prepare(query).all();
  return lines.map((s) => ({ ...(s as object) })) as EditorSuggestion[];
}

/** Finds a suggestion by its full id or a unique prefix. */
export function editorFindSuggestion(id: string): EditorSuggestion | null {
  const candidates = editorSuggestions().filter((o) => o.id === id || o.id.startsWith(id));
  return candidates.length === 1 ? candidates[0] : null;
}

export function editorSetStatus(id: string, status: SuggestionStatus, rationale: string | null): void {
  db().prepare('UPDATE suggestions SET status = ?, editor_note = COALESCE(?, editor_note), updated = ? WHERE id = ?').run(status, rationale, new Date().toISOString(), id);
}

export function editorMarkImplemented(id: string, versionId: string): void {
  db().prepare('UPDATE suggestions SET implemented_in = ?, updated = ? WHERE id = ?').run(versionId, new Date().toISOString(), id);
}

export function editorDeleteSuggestion(id: string): void {
  transaction(() => {
    const row = db().prepare('SELECT participant_id FROM suggestions WHERE id = ?').get(id) as { participant_id: string } | undefined;
    if (!row) return;
    db().prepare('DELETE FROM suggestions WHERE id = ?').run(id);
    addTombstone('suggestion', id);
    withdrawConsentIfUnused(row.participant_id, 'suggestion');
    deleteParticipantIfEmpty(row.participant_id);
  });
}

export type EditorComment = { id: string; target: string; text: string; created: string; locale: string; hiddenAt: string | null; hiddenReason: ReportReason | null };

const EDITOR_COMMENT_COLUMNS = 'id, target, text, created, locale, hidden_at AS hiddenAt, hidden_reason AS hiddenReason';

export function editorComments(target?: string): EditorComment[] {
  const query = `SELECT ${EDITOR_COMMENT_COLUMNS} FROM comments ${target ? 'WHERE target = ?' : ''} ORDER BY created DESC, rowid DESC`;
  const rows = target ? db().prepare(query).all(target) : db().prepare(query).all();
  return rows.map((r) => ({ ...(r as object) })) as EditorComment[];
}

/** Finds a comment by its full id or a unique prefix. */
export function editorFindComment(id: string): EditorComment | null {
  const candidates = editorComments().filter((c) => c.id === id || c.id.startsWith(id));
  return candidates.find((c) => c.id === id) ?? (candidates.length === 1 ? candidates[0] : null);
}

/** Moderation: the comment leaves every public list and count; its author still sees it with the reason. Open reports are decided by it. */
export function editorHideComment(id: string, reason: ReportReason, note: string | null): void {
  transaction(() => {
    const now = new Date().toISOString();
    db().prepare('UPDATE comments SET hidden_at = COALESCE(hidden_at, ?), hidden_reason = ?, hidden_note = ? WHERE id = ?').run(now, reason, note, id);
    decideReports(id, 'hidden');
    // Restoring a backup from before this moment must not publish the comment again; the kind carries the reason.
    tombstoneLog().prepare('INSERT OR REPLACE INTO tombstones (id_hash, kind, time) VALUES (?, ?, ?)').run(digest(`comment-hidden:${id}`), `comment-hidden:${reason}`, now);
  });
}

export function editorUnhideComment(id: string): void {
  transaction(() => {
    db().prepare('UPDATE comments SET hidden_at = NULL, hidden_reason = NULL, hidden_note = NULL WHERE id = ?').run(id);
    removeTombstone('comment-hidden', id);
  });
}

export type EditorReport = { commentId: string; reason: ReportReason; count: number; notes: string[]; created: string; updated: string; target: string; text: string; keptBefore: string | null };

/** Undecided reports, oldest first, with the comment they are about. */
export function editorReports(): EditorReport[] {
  const rows = db()
    .prepare(
      `SELECT r.comment_id AS commentId, r.reason, r.count, r.notes, r.created, r.updated, c.target, c.text,
              (SELECT MAX(decided) FROM comment_reports k WHERE k.comment_id = r.comment_id AND k.decision = 'kept') AS keptBefore
       FROM comment_reports r JOIN comments c ON c.id = r.comment_id WHERE r.decision IS NULL ORDER BY r.created ASC`,
    )
    .all() as (Omit<EditorReport, 'notes'> & { notes: string })[];
  return rows.map((r) => ({ ...r, notes: JSON.parse(r.notes) as string[] }));
}

/** The comment stays public. Returns how many open reports were closed. */
export function editorDismissReports(commentId: string): number {
  return transaction(() => decideReports(commentId, 'kept'));
}

/** Moderation: removes one comment and, if nothing else is left, the browser ID behind it. */
export function editorDeleteComment(id: string): boolean {
  return transaction(() => {
    const row = db().prepare('SELECT participant_id FROM comments WHERE id = ?').get(id) as { participant_id: string } | undefined;
    if (!row) return false;
    decideReports(id, 'deleted');
    db().prepare('DELETE FROM comments WHERE id = ?').run(id);
    addTombstone('comment', id);
    withdrawConsentIfUnused(row.participant_id, 'comment');
    deleteParticipantIfEmpty(row.participant_id);
    return true;
  });
}

/**
 * Preview only: adds synthetic comments, each from its own throw-away browser ID (its recovery code is discarded),
 * so the comment list can be tried out. Texts that already exist on the target are skipped.
 */
export function editorSeedComments(target: string, items: { text: string; minutesAgo: number }[], noticeVersion: string, locale: Locale): number {
  let added = 0;
  transaction(() => {
    for (const item of items) {
      if (db().prepare('SELECT 1 AS found FROM comments WHERE target = ? AND text = ?').get(target, item.text)) continue;
      const { participantId } = ensureParticipant(null);
      const created = new Date(Date.now() - item.minutesAgo * 60 * 1000).toISOString();
      db()
        .prepare('INSERT INTO comments (id, participant_id, target, text, content_hash, notice_version, created, locale) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(randomId(), participantId, target, item.text, digest(`comment:${target}:${item.text}`), noticeVersion, created, locale);
      added += 1;
    }
  });
  return added;
}

export function totals(): Record<string, number> {
  const countRows = (table: string) => (db().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  return {
    participant: countRows('participants'),
    session: countRows('sessions'),
    signature: countRows('signatures'),
    reaction: countRows('reactions'),
    suggestion: countRows('suggestions'),
    comment: countRows('comments'),
    hiddenComment: countRows('comments WHERE hidden_at IS NOT NULL'),
    openReport: countRows('comment_reports WHERE decision IS NULL'),
    consent: countRows('consents'),
    securityEvent: countRows('security_events'),
  };
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
}

/** A hidden comment stays visible to its author for this long, so that they can object; then it is deleted. */
export const HIDDEN_COMMENT_DAYS = 60;
/** The record of a decision about a report is kept for this long. */
export const DECIDED_REPORT_DAYS = 180;

/** Deletes records whose retention period has expired; a period of null deletes nothing. With dryRun it only counts them. */
export function purgeExpired(periods: RetentionPeriods, dryRun: boolean): Record<string, number> {
  const result: Record<string, number> = {};
  transaction(() => {
    const remove = (name: string, from: string, days: number | null, mark?: (row: Record<string, string>) => void) => {
      result[name] = 0;
      if (days === null) return;
      const limit = daysAgo(days);
      const lines = db().prepare(`SELECT * FROM ${from}`).all(limit) as Record<string, string>[];
      result[name] = lines.length;
      if (dryRun || !lines.length) return;
      for (const row of lines) mark?.(row);
      db().prepare(`DELETE FROM ${from}`).run(limit);
    };
    remove('signature', 'signatures WHERE created < ?', periods.signature, (r) => addTombstone('signature', r.id));
    remove('reaction', 'reactions WHERE created < ?', periods.reaction, (r) => addTombstone('reaction', `${r.participant_id}:${r.target}`));
    remove('suggestion', 'suggestions WHERE updated < ?', periods.suggestion, (r) => addTombstone('suggestion', r.id));
    remove('hiddenComment', 'comments WHERE hidden_at < ?', HIDDEN_COMMENT_DAYS, (r) => addTombstone('comment', r.id));
    remove('comment', 'comments WHERE created < ?', periods.comment, (r) => addTombstone('comment', r.id));
    remove('decidedReport', 'comment_reports WHERE decided < ?', DECIDED_REPORT_DAYS);
    remove('session', 'sessions WHERE last_seen < ?', periods.session);
    remove('securityEvent', 'security_events WHERE time < ?', periods.securityLog);
    result.unusedConsent = unusedConsents(!dryRun);
    // Browser IDs with no records left are deleted as well.
    const emptyOnes = db()
      .prepare(`SELECT id FROM participants k WHERE ${PURPOSES.map((p) => `NOT EXISTS (SELECT 1 FROM ${PURPOSE_TABLES[p]} WHERE participant_id = k.id)`).join(' AND ')}`)
      .all() as { id: string }[];
    result.emptyParticipants = emptyOnes.length;
    if (!dryRun) for (const b of emptyOnes) deleteParticipant(b.id);
  });
  // The tombstone log is kept for as long as the oldest backup lives; after that no backup holds the record.
  result.tombstoneLog = 0;
  if (periods.backup !== null) {
    const tombstoneDb = tombstoneLog();
    const limit = daysAgo(periods.backup);
    result.tombstoneLog = (tombstoneDb.prepare('SELECT COUNT(*) AS n FROM tombstones WHERE time < ?').get(limit) as { n: number }).n;
    if (!dryRun) tombstoneDb.prepare('DELETE FROM tombstones WHERE time < ?').run(limit);
  }
  if (!dryRun) checkpoint();
  return result;
}

/** After restoring a backup: deletes again any record that the tombstone log says was deleted. */
export function reapplyDeletionsAfterRestore(): Record<string, number> {
  const tombstoned = new Map((tombstoneLog().prepare('SELECT id_hash, kind FROM tombstones').all() as { id_hash: string; kind: string }[]).map((s) => [s.id_hash, s.kind]));
  const result = { participant: 0, signature: 0, suggestion: 0, reaction: 0, comment: 0, hiddenAgain: 0, unusedConsent: 0 };
  transaction(() => {
    for (const k of db().prepare('SELECT id FROM participants').all() as { id: string }[]) {
      if (tombstoned.has(digest(`participant:${k.id}`))) {
        db().prepare('DELETE FROM participants WHERE id = ?').run(k.id);
        result.participant += 1;
      }
    }
    for (const i of db().prepare('SELECT id FROM signatures').all() as { id: string }[]) {
      if (tombstoned.has(digest(`signature:${i.id}`))) {
        db().prepare('DELETE FROM signatures WHERE id = ?').run(i.id);
        result.signature += 1;
      }
    }
    for (const o of db().prepare('SELECT id FROM suggestions').all() as { id: string }[]) {
      if (tombstoned.has(digest(`suggestion:${o.id}`))) {
        db().prepare('DELETE FROM suggestions WHERE id = ?').run(o.id);
        result.suggestion += 1;
      }
    }
    for (const c of db().prepare('SELECT id FROM comments').all() as { id: string }[]) {
      if (tombstoned.has(digest(`comment:${c.id}`))) {
        db().prepare('DELETE FROM comments WHERE id = ?').run(c.id);
        result.comment += 1;
      }
    }
    for (const c of db().prepare('SELECT id FROM comments WHERE hidden_at IS NULL').all() as { id: string }[]) {
      const kind = tombstoned.get(digest(`comment-hidden:${c.id}`));
      if (!kind) continue;
      db().prepare('UPDATE comments SET hidden_at = ?, hidden_reason = ? WHERE id = ?').run(new Date().toISOString(), kind.slice('comment-hidden:'.length), c.id);
      result.hiddenAgain += 1;
    }
    for (const t of db().prepare('SELECT participant_id, target FROM reactions').all() as { participant_id: string; target: string }[]) {
      if (tombstoned.has(digest(`reaction:${t.participant_id}:${t.target}`))) {
        db().prepare('DELETE FROM reactions WHERE participant_id = ? AND target = ?').run(t.participant_id, t.target);
        result.reaction += 1;
      }
    }
    result.unusedConsent = unusedConsents(true);
  });
  return result;
}

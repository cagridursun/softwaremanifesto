import { participationResponse, identityDeletedResponse, requireSession, requireCollection } from '@/lib/api';
import { transaction } from '@/lib/db';
import { RequestError, readBody, readText, enforceRateLimit, requestLocale, endpoint, reply } from '@/lib/security';
import { currentDraft } from '@/lib/content';
import { COMMENT_LIMITS, containsLink } from '@/lib/comment-validation';
import { addComment, commentCount, listComments, deleteParticipantIfEmpty, ensureParticipant, removeComment, verifyConsent, withdrawConsentIfUnused } from '@/lib/participation';
import { findSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

/** Comments belong to a principle of the current draft ("principle:<id>"). */
function validateTarget(value: unknown): string {
  if (typeof value !== 'string' || value.length > 80) throw new RequestError(422, 'invalid-target');
  const valid = new Set(currentDraft().meta.principles.map((i) => `principle:${i.id}`));
  if (!valid.has(value)) throw new RequestError(422, 'invalid-target');
  return value;
}

/** Public read: the newest 3 comments of a principle (all with all=1) and their total. Authors are never included. */
export const GET = endpoint({ mutates: false }, (request) => {
  enforceRateLimit(request, 'comment-read', 120, 60, findSession(request)?.tokenHash);
  const params = new URL(request.url).searchParams;
  const target = validateTarget(params.get('target'));
  return reply({ comments: listComments(target, params.get('all') === '1' ? null : 3), count: commentCount(target) });
});

/** Posts a public, anonymous comment. The text is stored as plain text and never rendered as HTML. */
export const POST = endpoint({ mutates: true }, async (request) => {
  const body = await readBody(request, 4096);
  const session = findSession(request);
  enforceRateLimit(request, 'comment', session ? 12 : 30, 600, session?.tokenHash);
  if (session) enforceRateLimit(request, 'comment-daily', 30, 86400, session.tokenHash);
  // Per network address too: dropping the cookie must not give a fresh allowance.
  enforceRateLimit(request, 'comment-address', 60, 3600);
  const config = requireCollection(request, 'comment');
  const target = validateTarget(body.target);
  const text = readText(body.text, { key: 'text', label: 'fieldComment' }, COMMENT_LIMITS.min, COMMENT_LIMITS.max)!;
  if (containsLink(text)) throw new RequestError(422, 'comment-links', { field: 'text' });

  const result = transaction(() => {
    const context = ensureParticipant(session);
    verifyConsent(context.participantId, 'comment', config, body.consent, requestLocale(request));
    return { context, ...addComment(context.participantId, target, text, config.noticeVersion, requestLocale(request)) };
  });
  return participationResponse(request, { comment: result.comment, isNew: result.isNew, hidden: result.hidden, count: commentCount(target) }, result.context, result.isNew ? 201 : 200);
});

/** Deletes one of this browser's own comments. */
export const DELETE = endpoint({ mutates: true }, async (request) => {
  const body = await readBody(request, 512);
  const session = requireSession(request);
  enforceRateLimit(request, 'comment-delete', 60, 300, session.tokenHash);
  if (typeof body.id !== 'string' || body.id.length > 64) throw new RequestError(400, 'invalid-request');
  const id = body.id;
  const outcome = transaction(() => {
    const target = removeComment(session.participantId, id);
    const consentWithdrawn = target ? withdrawConsentIfUnused(session.participantId, 'comment') : null;
    return { target, consentWithdrawn, identityDeleted: target ? deleteParticipantIfEmpty(session.participantId) : false };
  });
  return identityDeletedResponse(request, { id, removed: outcome.target !== null, count: outcome.target ? commentCount(outcome.target) : null, consentWithdrawn: outcome.consentWithdrawn }, outcome.identityDeleted);
});

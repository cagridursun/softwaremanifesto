import { participationResponse, identityDeletedResponse, requireSession, requireCollection } from '@/lib/api';
import { transaction } from '@/lib/db';
import { RequestError, readBody, enforceRateLimit, requestLocale, endpoint } from '@/lib/security';
import { currentDraft } from '@/lib/content';
import { deleteParticipantIfEmpty, ensureParticipant, verifyConsent, addReaction, reactionCount, removeReaction, withdrawConsentIfUnused } from '@/lib/participation';
import { findSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

/** Valid targets: a principle of the current draft ("principle:<id>") or the draft itself ("draft:<version>"). */
function validateTarget(value: unknown): string {
  if (typeof value !== 'string' || value.length > 80) throw new RequestError(422, 'invalid-target');
  const draft = currentDraft();
  const valid = new Set([`draft:${draft.meta.id}`, ...draft.meta.principles.map((i) => `principle:${i.id}`)]);
  if (!valid.has(value)) throw new RequestError(422, 'invalid-target');
  return value;
}

/** Adds or removes support for a principle or the draft. A reaction is not a signature. */
export const POST = endpoint({ mutates: true }, async (request) => {
  const body = await readBody(request, 2048);
  const session = findSession(request);
  enforceRateLimit(request, 'reaction', 60, 300, session?.tokenHash);
  if (typeof body.active !== 'boolean') throw new RequestError(400, 'invalid-request');

  if (!body.active) {
    const existing = requireSession(request);
    // Undoing must work even if the target is no longer part of the current draft.
    const target = typeof body.target === 'string' ? body.target.slice(0, 80) : '';
    const outcome = transaction(() => {
      removeReaction(existing.participantId, target);
      const consentWithdrawn = withdrawConsentIfUnused(existing.participantId, 'reaction');
      return { consentWithdrawn, deleted: deleteParticipantIfEmpty(existing.participantId) };
    });
    return identityDeletedResponse(request, { active: false, target, count: reactionCount(target), consentWithdrawn: outcome.consentWithdrawn }, outcome.deleted);
  }

  const config = requireCollection(request, 'reaction');
  const target = validateTarget(body.target);
  const context = transaction(() => {
    const b = ensureParticipant(session);
    verifyConsent(b.participantId, 'reaction', config, body.consent, requestLocale(request));
    addReaction(b.participantId, target, config.noticeVersion);
    return b;
  });
  return participationResponse(request, { active: true, target, count: reactionCount(target) }, context);
});

import { identityDeletedResponse, requireSession } from '@/lib/api';
import { transaction } from '@/lib/db';
import { syncGitHub } from '@/lib/github';
import { RequestError, readBody, enforceRateLimit, endpoint, reply } from '@/lib/security';
import { isRecordId, deleteParticipantIfEmpty, getSuggestion, editSuggestion, withdrawConsentIfUnused, withdrawSuggestion } from '@/lib/participation';
import { suggestionFields } from '@/lib/suggestion-validation';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

// A missing record and someone else's record get the same reply, so the existence of other participants is not revealed.
const NOT_FOUND = () => new RequestError(404, 'notFound');

/** Rectification: the author can change a suggestion whose review has not started. */
export const PATCH = endpoint<Context>({ mutates: true }, async (request, { params }) => {
  const { id } = await params;
  const body = await readBody(request);
  const session = requireSession(request);
  enforceRateLimit(request, 'suggestion-edit', 20, 600, session.tokenHash);
  const existing = isRecordId(id) ? getSuggestion(session.participantId, id) : null;
  if (!existing) throw NOT_FOUND();
  const suggestion = editSuggestion(session.participantId, id, suggestionFields(existing.kind, body));
  if (!suggestion) throw NOT_FOUND();
  return reply({ suggestion });
});

/** Withdrawal: the suggestion is deleted. If nothing else is left, the browser ID is deleted too. */
export const DELETE = endpoint<Context>({ mutates: true }, async (request, { params }) => {
  const { id } = await params;
  const session = requireSession(request);
  enforceRateLimit(request, 'suggestion-withdraw', 30, 600, session.tokenHash);
  if (!isRecordId(id)) throw NOT_FOUND();
  const result = transaction(() => {
    if (!withdrawSuggestion(session.participantId, id)) return null;
    const consentWithdrawn = withdrawConsentIfUnused(session.participantId, 'suggestion');
    return { consentWithdrawn, deleted: deleteParticipantIfEmpty(session.participantId) };
  });
  if (!result) throw NOT_FOUND();
  void syncGitHub();
  return identityDeletedResponse(request, { withdrawnMessage: true, consentWithdrawn: result.consentWithdrawn }, result.deleted);
});

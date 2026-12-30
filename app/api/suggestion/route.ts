import { participationResponse, requireCollection } from '@/lib/api';
import { transaction } from '@/lib/db';
import { RequestError, readBody, errorMessage, enforceRateLimit, requestLocale, endpoint, reply } from '@/lib/security';
import { ensureParticipant, addSuggestion, getSuggestion, verifyConsent, isIdempotencyKeyUsed } from '@/lib/participation';
import { validateSuggestionInput } from '@/lib/suggestion-validation';
import { suggestionsPublished, syncGitHubBriefly } from '@/lib/github';
import { findSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

/** Submits a proposed principle or feedback. The initial status is "under review". It becomes a public GitHub issue when the configuration says so; otherwise only the editor sees the raw text. */
export const POST = endpoint({ mutates: true }, async (request) => {
  const body = await readBody(request);
  const session = findSession(request);
  enforceRateLimit(request, 'suggestion', session ? 10 : 30, 600, session?.tokenHash);
  if (session) enforceRateLimit(request, 'suggestion-daily', 30, 86400, session.tokenHash);
  // Per network address too: dropping the cookie must not give a fresh allowance.
  enforceRateLimit(request, 'suggestion-address', 60, 3600);
  const config = requireCollection(request, 'suggestion');
  const locale = requestLocale(request);

  const key = body.idempotencyKey;
  if (typeof key !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(key)) {
    throw new RequestError(422, 'reload-form');
  }
  const input = validateSuggestionInput(body);

  // A double click that arrives before the cookie is set: the same key never creates a second record.
  if (!session && isIdempotencyKeyUsed(key)) {
    return reply({ duplicate: true, message: errorMessage(locale, 'duplicate') });
  }

  const result = transaction(() => {
    const context = ensureParticipant(session);
    verifyConsent(context.participantId, 'suggestion', config, body.consent, locale);
    return { context, ...addSuggestion(context.participantId, input, key, config.noticeVersion, locale, suggestionsPublished()) };
  });
  if (result.suggestion.published && !result.suggestion.issueUrl) {
    await syncGitHubBriefly();
    result.suggestion = getSuggestion(result.context.participantId, result.suggestion.id) ?? result.suggestion;
  }
  return participationResponse(request, { suggestion: result.suggestion, isNew: result.isNew }, result.context, result.isNew ? 201 : 200);
});

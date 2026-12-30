import { participationResponse, identityDeletedResponse, requireSession, requireCollection } from '@/lib/api';
import { transaction } from '@/lib/db';
import { RequestError, readBody, enforceRateLimit, endpoint } from '@/lib/security';
import { DEFAULT_LOCALE, isLocale, routePath } from '@/lib/i18n/locales';
import { isOpenForSignature, versionOpenForSignature, getVersion, versionText } from '@/lib/content';
import { deleteParticipantIfEmpty, signatureCount, sign, withdrawSignature, ensureParticipant, verifyConsent, withdrawConsentIfUnused } from '@/lib/participation';
import { isValidId } from '@/lib/text';
import { findSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

/** Signs a version. The version and its content hash are verified on the server; the operation is idempotent. */
export const POST = endpoint({ mutates: true }, async (request) => {
  const body = await readBody(request, 2048);
  const session = findSession(request);
  // Many first-time visitors can share one address (an office, a mobile network), so the limit without a session is higher.
  enforceRateLimit(request, 'signature', session ? 12 : 60, 600, session?.tokenHash);
  // Dropping the cookie must not give a fresh allowance for ever; kept to one hour, as the privacy notice says.
  enforceRateLimit(request, 'signature-address', 150, 3600);
  const config = requireCollection(request, 'signature');

  const version = isValidId(body.version) ? getVersion(body.version) : null;
  // The locale the visitor read: if they read a translation, that translation's content hash is verified.
  const locale = isLocale(body.locale) ? body.locale : DEFAULT_LOCALE;
  if (!version || !isOpenForSignature(version)) {
    const current = versionOpenForSignature();
    throw new RequestError(409, 'version-changed', { current: current ? { id: current.id, address: routePath(locale, `/versions/${current.id}`) } : null });
  }
  const text = versionText(version, locale);
  if (locale !== DEFAULT_LOCALE && text.status !== 'current') {
    // No translation, or a stale one: the signature has to be given on the Turkish text.
    throw new RequestError(409, 'translation-stale', { current: { id: version.id, address: routePath(DEFAULT_LOCALE, `/versions/${version.id}`) } });
  }
  if (body.digest !== text.digest) {
    throw new RequestError(409, 'version-changed', { current: { id: version.id, address: routePath(locale, `/versions/${version.id}`) } });
  }

  const result = transaction(() => {
    const context = ensureParticipant(session);
    verifyConsent(context.participantId, 'signature', config, body.consent, locale);
    const isNew = sign(context.participantId, version.id, text.digest, config.noticeVersion, locale);
    return { context, isNew };
  });
  return participationResponse(request, { signed: true, isNew: result.isNew, version: version.id, count: signatureCount(version.id) }, result.context);
});

/** Withdraws a signature: the record is deleted and drops out of the total. If nothing else is left, the browser ID is deleted too. */
export const DELETE = endpoint({ mutates: true }, async (request) => {
  const body = await readBody(request, 1024);
  const session = requireSession(request);
  enforceRateLimit(request, 'signature-withdraw', 20, 600, session.tokenHash);
  if (!isValidId(body.version)) throw new RequestError(422, 'invalid-field', { field: 'version', label: 'fieldVersion' });
  const versionId = body.version;
  const outcome = transaction(() => {
    withdrawSignature(session.participantId, versionId);
    const consentWithdrawn = withdrawConsentIfUnused(session.participantId, 'signature');
    return { consentWithdrawn, deleted: deleteParticipantIfEmpty(session.participantId) };
  });
  return identityDeletedResponse(request, { signed: false, version: versionId, count: signatureCount(versionId), consentWithdrawn: outcome.consentWithdrawn }, outcome.deleted);
});

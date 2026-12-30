import { RequestError, reply, requestLocale } from './security';
import type { ParticipantContext } from './participation';
import { type Session, clearCookies, findSession, sessionCookie } from './session';
import { type DataProcessingConfig, type Purpose, dataProcessingState, purposeOpen } from './data-processing';

/** For operations that collect new personal data: rejected while the configuration (or its translation into the visitor's locale) is incomplete or the purpose is switched off. */
export function requireCollection(request: Request, purpose: Purpose): DataProcessingConfig {
  const { config } = dataProcessingState();
  if (!config || !purposeOpen(purpose, requestLocale(request))) throw new RequestError(503, 'collection-closed');
  return config;
}

export function requireSession(request: Request): Session {
  const session = findSession(request);
  if (!session) throw new RequestError(401, 'no-session');
  return session;
}

/** On first participation, adds the browser cookie and the one-time recovery code to the response. */
export function participationResponse(request: Request, data: Record<string, unknown>, context: ParticipantContext, status = 200): Response {
  const cookies = context.newToken ? [sessionCookie(request, context.newToken)] : [];
  return reply(context.recoveryCode ? { ...data, recoveryCode: context.recoveryCode } : data, status, {}, cookies);
}

/** Reply to a deletion: tells the browser whether its whole identity went and which consent ended with its last record. */
export function identityDeletedResponse(request: Request, data: Record<string, unknown>, deleted: boolean): Response {
  return reply({ ...data, identityDeleted: deleted }, 200, {}, deleted ? clearCookies(request) : []);
}

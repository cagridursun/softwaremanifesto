import { RequestError, readBody, securityEvent, enforceRateLimit, endpoint, reply } from '@/lib/security';
import { openSessionWithRecovery } from '@/lib/participation';
import { sessionCookie } from '@/lib/session';

export const dynamic = 'force-dynamic';

/**
 * Access from another device with a recovery code. The code travels only in the POST body; it is
 * never written to a URL, a log or a response. A wrong code and a missing record get the same reply.
 */
export const POST = endpoint({ mutates: true }, async (request) => {
  enforceRateLimit(request, 'recovery', 6, 900);
  // No limit shared by all visitors: a 125-bit code cannot be guessed, and a shared limit would let one client lock everyone out.
  const body = await readBody(request, 1024);
  const token = typeof body.code === 'string' && body.code.length <= 80 ? openSessionWithRecovery(body.code) : null;
  if (!token) {
    securityEvent('recovery-failed');
    throw new RequestError(404, 'code-not-found');
  }
  return reply({ ok: true }, 200, {}, [sessionCookie(request, token)]);
});

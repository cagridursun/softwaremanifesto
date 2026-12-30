import { requireSession } from '@/lib/api';
import { enforceRateLimit, endpoint, reply } from '@/lib/security';
import { rotateRecoveryCode } from '@/lib/participation';

export const dynamic = 'force-dynamic';

/** Issues a new recovery code and invalidates the old one. The code is shown once, in this response only. */
export const POST = endpoint({ mutates: true }, (request) => {
  const session = requireSession(request);
  enforceRateLimit(request, 'recovery-rotate', 5, 3600, session.tokenHash);
  return reply({ recoveryCode: rotateRecoveryCode(session.participantId) });
});

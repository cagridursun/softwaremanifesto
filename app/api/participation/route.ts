import { identityDeletedResponse, requireSession } from '@/lib/api';
import { transaction } from '@/lib/db';
import { syncGitHub } from '@/lib/github';
import { enforceRateLimit, endpoint, reply } from '@/lib/security';
import { deleteParticipant, myRecords } from '@/lib/participation';
import { findSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

/** A person's own records only. With ?download=1 they are served as a JSON file (access and portability). */
export const GET = endpoint({ mutates: false }, (request) => {
  const session = findSession(request);
  enforceRateLimit(request, 'participate', 120, 60, session?.tokenHash);
  const record = session ? myRecords(session.participantId) : null;
  if (!record) return reply({ participant: false });
  if (new URL(request.url).searchParams.get('download') === '1') {
    return reply(
      {
        description: 'All records linked to this browser ID on the Software Labour Manifesto site.',
        exportedAt: new Date().toISOString(),
        records: record,
      },
      200,
      { 'Content-Disposition': 'attachment; filename="my-participation-data.json"' },
    );
  }
  return reply({ participant: true, records: record });
});

/** Erasure: every signature, reaction, suggestion, consent and session record linked to this browser ID is deleted. */
export const DELETE = endpoint({ mutates: true }, (request) => {
  const session = requireSession(request);
  enforceRateLimit(request, 'participation-delete', 10, 600, session.tokenHash);
  transaction(() => deleteParticipant(session.participantId));
  void syncGitHub();
  return identityDeletedResponse(request, { deleted: true }, true);
});

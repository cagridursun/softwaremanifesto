import { enforceRateLimit, endpoint, reply } from '@/lib/security';
import { myRecords } from '@/lib/participation';
import { findSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

const EMPTY = { participant: false, signatures: [], reactions: [], comments: [], consents: [] };

/** This browser's own participation state, used to show buttons as "signed" / "supported". */
export const GET = endpoint({ mutates: false }, (request) => {
  const session = findSession(request);
  enforceRateLimit(request, 'status', 240, 60, session?.tokenHash);
  if (!session) return reply(EMPTY);
  const record = myRecords(session.participantId);
  if (!record) return reply(EMPTY);
  return reply({
    participant: true,
    signatures: record.signatures.map((i) => i.version),
    reactions: record.reactions.map((t) => t.target),
    comments: record.comments.map((c) => c.id),
    consents: record.consents.map((r) => ({ purpose: r.purpose, textVersion: r.textVersion })),
  });
});

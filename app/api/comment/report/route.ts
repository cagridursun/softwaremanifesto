import { REPORT_NOTE_MAX, isReportReason, reportNoteRequired } from '@/lib/comment-validation';
import { transaction } from '@/lib/db';
import { isRecordId, reportComment } from '@/lib/participation';
import { RequestError, clientKey, endpoint, enforceRateLimit, rateLimit, readBody, readText, reply } from '@/lib/security';

export const dynamic = 'force-dynamic';

/**
 * Reports a public comment to the editor. Open to every visitor, with or without a record, and also while
 * participation is closed. No cookie is set and nothing about the reporter is stored; the limits use the
 * in-memory network key only. An unknown comment gets the same reply as a known one.
 */
export const POST = endpoint({ mutates: true }, async (request) => {
  const body = await readBody(request, 4096);
  enforceRateLimit(request, 'comment-report', 10, 3600);
  const { id, reason } = body;
  if (!isRecordId(id) || !isReportReason(reason)) throw new RequestError(400, 'invalid-request');
  const note = readText(body.note, { key: 'note', label: 'fieldNote' }, 1, REPORT_NOTE_MAX, reportNoteRequired(reason));
  // Repeating the same report within an hour does not raise the count.
  if (rateLimit(`report:${clientKey(request)}:${id}:${reason}`, 1, 3600)) transaction(() => reportComment(id, reason, note));
  return reply({ reported: true });
});

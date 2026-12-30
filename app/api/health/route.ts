import { currentDraft } from '@/lib/content';
import { db } from '@/lib/db';
import { reply } from '@/lib/security';

export const dynamic = 'force-dynamic';

/** For the container health check and uptime monitoring: can the database be read and the content be parsed? No detail is exposed. */
export function GET(): Response {
  try {
    db().prepare('SELECT 1 FROM participants LIMIT 1').get();
    currentDraft();
    return reply({ ok: true });
  } catch (error) {
    console.error('[health] check failed:', error instanceof Error ? error.name : 'unknown');
    return reply({ ok: false }, 503);
  }
}

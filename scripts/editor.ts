/**
 * The editor's local command line tool. It only touches files and the database on this machine;
 * it does not work over the network and never sends raw submissions to any external service.
 *
 * Usage: npx tsx scripts/editor.ts <command>   (details: npx tsx scripts/editor.ts help)
 */
import fs from 'node:fs';
import path from 'node:path';

// Keep the experimental node:sqlite warning out of the output.
const originalEmitWarning = process.emitWarning.bind(process);
process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
  if (String(warning).includes('SQLite')) return;
  (originalEmitWarning as (...a: unknown[]) => void)(warning, ...rest);
}) as typeof process.emitWarning;

// Read .env.local / .env so the tool uses the same settings as the app (existing variables win).
for (const file of ['.env.local', '.env']) {
  const routePath = path.join(process.cwd(), file);
  if (fs.existsSync(routePath)) {
    try {
      process.loadEnvFile(routePath);
    } catch {
      /* an unreadable settings file is ignored */
    }
  }
}

type Flags = Record<string, string | true>;

function parseArgs(input: string[]): { breadcrumb: string[]; flags: Flags } {
  const breadcrumb: string[] = [];
  const flags: Flags = {};
  for (let i = 0; i < input.length; i += 1) {
    const part = input[i];
    if (part.startsWith('--')) {
      const name = part.slice(2);
      const next = input[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        flags[name] = next;
        i += 1;
      } else {
        flags[name] = true;
      }
    } else {
      breadcrumb.push(part);
    }
  }
  return { breadcrumb, flags };
}

const HELP = `
Editor tool — Software Labour Manifesto

  status                                        Mode, database, version and totals
  suggestion list [--status <status>]           List suggestions (raw text is not shown)
  suggestion show <id>                          Show the raw text of one suggestion
  suggestion status <id> <status> --rationale "..."
                                                Set status: under-review | in-consideration | accepted | not-included
  suggestion implemented <id> --version <id>    Record the version in which an accepted suggestion landed
  suggestion delete <id> --yes                  Delete a suggestion and, if nothing else is left, the browser ID
  comment list                                  List public comments (they are public, so their text is shown)
  comment hide <id> --reason <reason> [--note "..."]
                                                Take a comment off the site. Its author sees the reason and the note.
                                                Reasons: personal-data | harassment | illegal | spam | other
  comment unhide <id>                           Publish a hidden comment again
  comment delete <id> --yes                     Remove a comment for good; its author gets no reason (prefer "hide")
  report list                                   Open reports with the comment they are about
  report dismiss <comment id>                   Close the open reports; the comment stays public
  comment seed-demo                             Preview only: add 5 synthetic comments to principle 1
  draft validate                                Validate the text and the meta file
  draft seal <id> --summary "..." [--principle <slug>] [--locales <en,de|all>] --reviewed
                                                Give the text a new version id and record the change.
                                                --locales: translations you updated for the new text
  draft note --summary "..." [--principle <slug>] --reviewed
                                                Add another change note to the current version
  version open <id> --summary "..." --reviewed  Open the current text for signature (live use)
  version close <id>                            Close a version for signature
  translation status                            Translation state per locale (current | stale | inconsistent | missing)
  translation approve <en,de|all>               Approve translations against the current Turkish text
  purge [--dry-run]                             Delete records past their retention period (--dry-run: count only)
  backup <directory>                            Write a consistent copy of the database and delete copies past backup.retentionDays
  launch check                                  Check every precondition for going live (exit code 1 if something is missing)
  after-restore                                 Re-delete or re-hide what was deleted or hidden after the backup was made

A suggestion id can be given in full or as a unique prefix.
For the live database: $env:SITE_MODE = 'live' (PowerShell) or SITE_MODE=live (POSIX shells)
`;

function fail(message: string): never {
  console.error(`Error: ${message}`);
  process.exit(1);
}

function stringFlag(flags: Flags, name: string): string | null {
  const value = flags[name];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

const CHECKLIST = `
Re-identification check before publishing. The note goes into the public change history:
  [ ] No names of people, workplaces, teams or products
  [ ] No detail that could single out the person who made the suggestion (date, place, title, incident)
  [ ] No submission id and no quote from raw suggestion text
  [ ] It only says what changed in the text, and why
Once you have checked, run the command again with --reviewed.
`;

async function run(): Promise<void> {
  const { breadcrumb, flags } = parseArgs(process.argv.slice(2));
  const [command, alt, ...rest] = breadcrumb;

  if (!command || command === 'help' || flags.help) {
    console.log(HELP);
    return;
  }

  const { siteMode } = await import('../lib/settings');
  const db = await import('../lib/db');
  const content = await import('../lib/content');
  const participation = await import('../lib/participation');
  const publishing = await import('../lib/publishing');
  const { dataProcessingState, retentionPeriods } = await import('../lib/data-processing');
  const { REPORT_NOTE_MAX, REPORT_REASONS, isReportReason } = await import('../lib/comment-validation');
  const { STATUS_NAMES, SUGGESTION_KINDS, formatDate } = await import('../lib/text');

  const mode = siteMode();
  const title = () => console.log(`[${mode === 'live' ? 'LIVE' : 'preview'}] database: ${path.relative(process.cwd(), db.databaseFile())}\n`);

  const readSummary = (): string => {
    const digest = stringFlag(flags, 'summary') ?? fail('Write a short change note with --summary "...".');
    const problems = publishing.lintSummary(digest);
    if (problems.length) fail(`The note cannot be published:\n  - ${problems.join('\n  - ')}`);
    if (!flags['reviewed']) {
      console.log(`Note: ${digest}\n${CHECKLIST}`);
      process.exit(1);
    }
    return digest;
  };

  const findSuggestion = (id: string | undefined) => {
    if (!id) fail('Give the suggestion id.');
    return participation.editorFindSuggestion(id) ?? fail(`"${id}" does not match exactly one suggestion. Look up the id with "suggestion list".`);
  };

  const findComment = (id: string | undefined) => {
    if (!id) fail('Give the comment id (see "comment list" or "report list").');
    return participation.editorFindComment(id) ?? fail(`"${id}" does not match exactly one comment.`);
  };

  try {
    if (command === 'launch') {
      if (alt !== 'check') fail('Subcommand: check');
      title();
      const { launchChecks } = await import('../lib/launch-check');
      const results = launchChecks();
      const marks = { pass: 'PASS', fail: 'FAIL', note: 'NOTE' };
      for (const r of results) console.log(`${marks[r.state]}  ${r.name.padEnd(36)} ${r.detail}`);
      const failed = results.filter((r) => r.state === 'fail').length;
      console.log(failed ? `\nNot ready: ${failed} check(s) failed. See docs/launch-runbook.md.` : '\nReady to launch.');
      process.exitCode = failed ? 1 : 0;
      return;
    }

    if (command === 'status') {
      title();
      const draft = content.currentDraft();
      const processing = dataProcessingState();
      const open = content.versionOpenForSignature();
      console.log(`Current draft   : ${draft.meta.id} (${draft.manifesto.principles.length} principles, updated ${draft.meta.updated})`);
      console.log(`Text consistent : ${draft.consistent ? 'yes' : 'NO — the text changed, "draft seal" is needed'}`);
      console.log(`Open to sign    : ${open ? `${open.id}${open.kind === 'trial' ? ' (trial version)' : ''}` : 'none'}`);
      console.log(`Data collection : ${processing.collectionOpen ? 'open' : 'CLOSED'}`);
      console.log(`Translations    : ${Object.entries(publishing.translationStates()).map(([d, status]) => `${d}=${status}`).join('  ')}`);
      if (processing.missing.length) console.log(`Missing settings:\n  - ${processing.missing.join('\n  - ')}`);
      console.log('\nTotals (no list of people is ever produced):');
      for (const [name, count] of Object.entries(participation.totals())) console.log(`  ${name.padEnd(14)} ${count}`);
      return;
    }

    if (command === 'suggestion') {
      title();
      if (alt === 'list') {
        const status = stringFlag(flags, 'status');
        if (status && !participation.SUGGESTION_STATUSES.includes(status as never)) fail(`Invalid status. Options: ${participation.SUGGESTION_STATUSES.join(', ')}`);
        const list = participation.editorSuggestions((status as never) ?? undefined);
        if (!list.length) {
          console.log('There are no suggestions.');
          return;
        }
        const draft = content.currentDraft();
        for (const o of list) {
          const principle = o.principle ? (draft.manifesto.principles.find((i) => i.id === o.principle)?.no ?? '?') + '. principle' : 'general';
          console.log(`${o.id}  ${STATUS_NAMES[o.status].padEnd(18)} ${SUGGESTION_KINDS[o.kind].padEnd(24)} ${String(principle).padEnd(9)} version ${o.version}  ${o.locale}  ${formatDate(o.created)}`);
        }
        console.log(`\n${list.length} suggestion(s). For the raw text: npx tsx scripts/editor.ts suggestion show <id>`);
        return;
      }
      if (alt === 'show') {
        const o = findSuggestion(rest[0]);
        console.log(`Id            : ${o.id}`);
        console.log(`Kind          : ${SUGGESTION_KINDS[o.kind]}`);
        console.log(`Principle     : ${o.principle ?? '—'}`);
        console.log(`Version read  : ${o.version}`);
        console.log(`Status        : ${STATUS_NAMES[o.status]}`);
        console.log(`Submitted     : ${o.created}`);
        console.log(`UI locale     : ${o.locale}`);
        if (o.title) console.log(`\nProposed title:\n${o.title}`);
        console.log(`\nText:\n${o.text}`);
        if (o.rationale) console.log(`\nRationale:\n${o.rationale}`);
        if (o.editorNote) console.log(`\nEditor's note:\n${o.editorNote}`);
        if (o.implementedIn) console.log(`\nImplemented in version: ${o.implementedIn}`);
        console.log('\nNote: this output is a raw submission. Do not paste it into the repository, shared documents or external services.');
        return;
      }
      if (alt === 'status') {
        const o = findSuggestion(rest[0]);
        const status = rest[1];
        if (!status || !participation.SUGGESTION_STATUSES.includes(status as never)) fail(`Choose a status: ${participation.SUGGESTION_STATUSES.join(' | ')}`);
        const rationale = stringFlag(flags, 'rationale');
        if ((status === 'accepted' || status === 'not-included') && !rationale) fail('A decision needs --rationale "...". The author sees the rationale on their own status screen.');
        if (rationale && [...rationale].length > 1000) fail('The rationale can be at most 1000 characters.');
        participation.editorSetStatus(o.id, status as never, rationale);
        console.log(`Suggestion ${o.id.slice(0, 8)}… → ${STATUS_NAMES[status]}${rationale ? ' (rationale saved)' : ''}`);
        if (status === 'accepted') console.log('Note: accepting only records the editorial decision. The manifesto text changes when you prepare a new version and run "draft seal".');
        return;
      }
      if (alt === 'implemented') {
        const o = findSuggestion(rest[0]);
        const version = stringFlag(flags, 'version') ?? fail('Give --version <version id>.');
        if (version !== content.currentDraft().meta.id && !content.getVersion(version)) fail(`Version not found: ${version}`);
        if (o.status !== 'accepted') fail('Only an accepted suggestion can be linked to a version.');
        participation.editorMarkImplemented(o.id, version);
        console.log(`Suggestion ${o.id.slice(0, 8)}… recorded as implemented in ${version}. The author sees this on their own status screen.`);
        return;
      }
      if (alt === 'delete') {
        const o = findSuggestion(rest[0]);
        if (!flags.yes) fail('Deletion cannot be undone. Add --yes to confirm.');
        participation.editorDeleteSuggestion(o.id);
        console.log(`Suggestion ${o.id.slice(0, 8)}… deleted.`);
        return;
      }
      fail('Subcommand: list | show | status | implemented | delete');
    }

    if (command === 'comment') {
      title();
      if (alt === 'list') {
        const list = participation.editorComments();
        if (!list.length) {
          console.log('There are no comments.');
          return;
        }
        for (const c of list) console.log(`${c.id}  ${c.target.padEnd(34)} ${c.locale}  ${formatDate(c.created)}  ${c.hiddenAt ? `[hidden: ${c.hiddenReason}] ` : ''}${c.text.replace(/\s+/g, ' ').slice(0, 70)}`);
        console.log(`\n${list.length} comment(s). Comments are public; take one off the site with: comment hide <id> --reason <reason>`);
        return;
      }
      if (alt === 'hide') {
        const c = findComment(rest[0]);
        const reason = stringFlag(flags, 'reason');
        if (!isReportReason(reason)) fail(`Give --reason: ${REPORT_REASONS.join(' | ')}`);
        const note = stringFlag(flags, 'note');
        if (note && [...note].length > REPORT_NOTE_MAX) fail(`The note can be at most ${REPORT_NOTE_MAX} characters.`);
        participation.editorHideComment(c.id, reason, note);
        console.log(`Comment ${c.id.slice(0, 8)}… hidden (${reason}). Its author sees the reason${note ? ' and your note' : ''}. It is deleted after ${participation.HIDDEN_COMMENT_DAYS} days.`);
        return;
      }
      if (alt === 'unhide') {
        const c = findComment(rest[0]);
        if (!c.hiddenAt) fail('This comment is not hidden.');
        participation.editorUnhideComment(c.id);
        console.log(`Comment ${c.id.slice(0, 8)}… is public again.`);
        return;
      }
      if (alt === 'delete') {
        const { id } = findComment(rest[0]);
        if (!flags.yes) fail('Deletion cannot be undone. Add --yes to confirm.');
        participation.editorDeleteComment(id);
        console.log(`Comment ${id.slice(0, 8)}… deleted.`);
        return;
      }
      if (alt === 'seed-demo') {
        if (mode === 'live') fail('Demo comments are only for the preview database. Unset SITE_MODE=live.');
        const draft = content.currentDraft();
        const first = draft.meta.principles[0];
        const added = participation.editorSeedComments(
          `principle:${first.id}`,
          [
            { text: 'Bu ilke tam olarak yıllardır yaşadığımız şeyi adlandırıyor: kodu araç da yazsa, ortaya çıkan işin sorumluluğu ve değeri insanda kalıyor.', minutesAgo: 60 * 26 },
            { text: 'Ekibimizde yapay zekâ ile hızlanan işin “artık daha az emek” demek olduğu varsayılıyor. Değerin ölçüsü satır sayısı değil, alınan kararlar.', minutesAgo: 60 * 20 },
            { text: 'Katılıyorum, ama “değer” kısmı somutlaşmalı: kim neye karar verdi, kim hata yaptığında sorumluluk aldı, bunlar görünür olmalı.', minutesAgo: 60 * 9 },
            { text: 'Junior olarak benim için en önemli cümle bu. Araçla yazdığım kodu anlamam ve savunabilmem gerektiğini söylemek bana yön veriyor.', minutesAgo: 60 * 3 },
            { text: 'Bence ilk cümle biraz soyut kalıyor. Bir örnek ya da kısa bir günlük hayat senaryosu eklense daha çok kişiye ulaşır.', minutesAgo: 12 },
          ],
          'preview-demo',
          'tr',
        );
        console.log(`${added} demo comment(s) added to principle ${first.id} (synthetic, preview database only).`);
        return;
      }
      fail('Subcommand: list | hide | unhide | delete | seed-demo');
    }

    if (command === 'report') {
      title();
      if (alt === 'list') {
        const list = participation.editorReports();
        if (!list.length) {
          console.log('There are no open reports.');
          return;
        }
        for (const r of list) {
          console.log(`${r.commentId}  ${r.reason} ×${r.count}  first ${r.created.slice(0, 16)}Z  last ${r.updated.slice(0, 16)}Z  ${r.target}${r.keptBefore ? `  (kept before on ${r.keptBefore.slice(0, 10)})` : ''}`);
          console.log(`  Comment: ${r.text.replace(/\s+/g, ' ')}`);
          for (const note of r.notes) console.log(`  Note:    ${note.replace(/\s+/g, ' ')}`);
        }
        console.log(`\n${list.length} open report(s). Decide with: comment hide <id> --reason <reason>   or   report dismiss <id>`);
        return;
      }
      if (alt === 'dismiss') {
        const c = findComment(rest[0]);
        console.log(`${participation.editorDismissReports(c.id)} report(s) closed; comment ${c.id.slice(0, 8)}… stays public.`);
        return;
      }
      fail('Subcommand: list | dismiss');
    }

    if (command === 'draft') {
      if (alt === 'validate') {
        const draft = content.currentDraft();
        console.log(`Version ${draft.meta.id}: ${draft.manifesto.principles.length} principles, ${draft.manifesto.sections.length} sections, ${draft.manifesto.sources.length} sources.`);
        console.log(`Content hash: ${draft.digest}`);
        console.log(draft.consistent ? 'The text matches the hash in the meta file.' : 'WARNING: the text has changed. For a new id: npx tsx scripts/editor.ts draft seal <id> --summary "..."');
        process.exitCode = draft.consistent ? 0 : 2;
        return;
      }
      if (alt === 'seal') {
        const id = rest[0] ?? fail('Give the new version id. Example: 0.2-draft');
        const digest = readSummary();
        const result = publishing.sealDraft(id, digest, stringFlag(flags, 'principle'), publishing.parseLocaleList(stringFlag(flags, 'locales')));
        console.log(`Draft ${result.id} sealed.\nContent hash: ${result.contentHash}\nArchive copy: content/versions/${result.id}/`);
        if (result.staleTranslations.length) {
          console.log(`Translations not updated: ${result.staleTranslations.join(', ')}. These locales show a "stale translation" note and signing is closed in them.`);
          console.log('After updating a translation: npx tsx scripts/editor.ts translation approve <locale>');
        }
        return;
      }
      if (alt === 'note') {
        publishing.addChangeNote(readSummary(), stringFlag(flags, 'principle'));
        console.log('Change note added.');
        return;
      }
      fail('Subcommand: validate | seal | note');
    }

    if (command === 'version') {
      const id = rest[0] ?? fail('Give the version id.');
      if (alt === 'open') {
        const result = publishing.openVersionForSignature(id, readSummary());
        console.log(`Version ${result.id} opened for signature (content hash ${result.contentHash}).`);
        console.log(`Translations added to the version: ${result.locales.length ? result.locales.join(', ') : 'none (only the Turkish text can be signed)'}`);
        console.log(mode === 'live' ? 'Signatures of the previous version were not carried over.' : 'Note: in the local preview only the trial version can be signed; this version is signed in live mode.');
        return;
      }
      if (alt === 'close') {
        publishing.closeVersion(id);
        console.log(`Version ${id} closed for signature. Its text stays readable in the archive.`);
        return;
      }
      fail('Subcommand: open | close');
    }

    if (command === 'translation') {
      if (alt === 'status') {
        for (const [locale, status] of Object.entries(publishing.translationStates())) console.log(`  ${locale}  ${status}`);
        return;
      }
      if (alt === 'approve') {
        const result = publishing.approveTranslations(publishing.parseLocaleList(rest[0] ?? null));
        console.log(`Approved translations: ${result.approved.join(', ')}`);
        if (result.added.length) console.log(`Added to the archive copy of the current draft: ${result.added.join(', ')}`);
        if (result.conflicting.length) {
          console.log(`WARNING: ${result.conflicting.join(', ')} translation is already sealed in this version and differs. The copy in the version was not changed;`);
          console.log('to publish the corrected translation, assign a new version id with "draft seal".');
        }
        return;
      }
      fail('Subcommand: status | approve');
    }

    if (command === 'purge') {
      title();
      const periods = retentionPeriods() ?? fail('Retention periods could not be read: the data processing configuration is missing or is not valid JSON.');
      const unknown = Object.entries(periods).filter(([, days]) => days === null).map(([name]) => name);
      if (unknown.length) console.log(`WARNING: no retention period is set for ${unknown.join(', ')}; nothing is purged there.`);
      const dryRun = !!flags['dry-run'];
      const result = participation.purgeExpired(periods, dryRun);
      console.log(dryRun ? 'Dry run — records that would be deleted:' : 'Records deleted:');
      for (const [name, count] of Object.entries(result)) console.log(`  ${name.padEnd(14)} ${count}`);
      return;
    }

    if (command === 'backup') {
      title();
      const directory = alt ?? fail('Give the directory for the copies.');
      const days = retentionPeriods()?.backup ?? fail('backup.retentionDays is not set in the data processing configuration.');
      const { file, removed } = db.backupDatabase(path.resolve(directory), days);
      console.log(`Backup written: ${file}`);
      if (removed.length) console.log(`Deleted, older than ${days} days: ${removed.join(', ')}`);
      return;
    }

    if (command === 'after-restore') {
      title();
      const result = participation.reapplyDeletionsAfterRestore();
      console.log('Deleted or hidden again according to the tombstone log:');
      for (const [name, count] of Object.entries(result)) console.log(`  ${name.padEnd(14)} ${count}`);
      return;
    }

    fail(`Unknown command: ${command}. Help: npx tsx scripts/editor.ts help`);
  } catch (error) {
    if (error instanceof content.ContentError) fail(error.message);
    throw error;
  } finally {
    db.closeDatabases();
  }
}

void run();

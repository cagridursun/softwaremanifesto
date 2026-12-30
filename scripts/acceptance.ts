/**
 * End-to-end acceptance test. Starts the built app on a separate port with temporary content and
 * data directories and exercises the participation flows with real HTTP requests. It never touches
 * the project's own content/ and data/ directories, sends nothing to the outside network and
 * makes no real social media post.
 *
 * Run: npm run build  →  npm run test:acceptance
 *   npm run test:acceptance -- site      pages and flows only (depends on interface texts)
 *   npm run test:acceptance -- backend   API, editor tool and operations only (independent of interface texts)
 * The two parts share nothing, so they can run at the same time with different ACCEPTANCE_PORT values.
 * With ACCEPTANCE_STANDALONE=1 it drives the standalone server of a build made with NEXT_OUTPUT=standalone.
 */
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { type Dictionary, type Locale, b, dictionary, displayVersion, plural } from '../lib/i18n';

const ROOT = process.cwd();
const DIST = process.env.NEXT_DIST_DIR || '.next';
const STANDALONE = process.env.ACCEPTANCE_STANDALONE === '1';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'slm-acceptance-'));
const CONTENT = path.join(TMP, 'content');
const DATA = path.join(TMP, 'data');
const PORT = Number(process.env.ACCEPTANCE_PORT) || 3217;
const BASE = `http://127.0.0.1:${PORT}`;

let passed = 0;
const failures: string[] = [];

function check(name: string, condition: unknown, detail = ''): void {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(name);
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

/**
 * Copies the project's content as it was before any version was opened for signature: the tests open
 * their own version 1.0, and must not depend on what has been published since.
 */
function copyContent(target: string): void {
  fs.cpSync(path.join(ROOT, 'content'), target, { recursive: true });
  const versions = path.join(target, 'versions');
  const opened = fs.readdirSync(versions).filter((id) => {
    const record = path.join(versions, id, 'version.json');
    return fs.existsSync(record) && JSON.parse(fs.readFileSync(record, 'utf8')).kind === 'open-for-signature';
  });
  for (const id of opened) fs.rmSync(path.join(versions, id), { recursive: true });
  const changelog = path.join(versions, 'changelog.json');
  const entries = JSON.parse(fs.readFileSync(changelog, 'utf8')) as { version: string }[];
  fs.writeFileSync(changelog, JSON.stringify(entries.filter((entry) => !opened.includes(entry.version)), null, 2));
}

function section(name: string): void {
  console.log(`\n${name}`);
}

/* ----------------------------- Server ----------------------------- */

let server: ChildProcess | null = null;

async function startServer(extraEnv: Record<string, string> = {}): Promise<void> {
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'production', CONFIG_DIR: path.join(ROOT, 'config'), PORT: String(PORT), HOSTNAME: '127.0.0.1', SITE_LOCALES: '', TRUSTED_PROXY: '', SECURITY_CONTACT: '', PUBLIC_REPOSITORY_URL: '', CONTENT_DIR: CONTENT, DATA_DIR: DATA, SITE_MODE: 'preview', PUBLIC_SITE_URL: '', SEARCH_INDEXING: '', ...extraEnv };
  const nextStart = [path.join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next'), 'start', '--hostname', '127.0.0.1', '--port', String(PORT)];
  server = spawn(process.execPath, STANDALONE ? [path.join(ROOT, DIST, 'standalone', 'server.js')] : nextStart, {
    cwd: STANDALONE ? path.join(ROOT, DIST, 'standalone') : ROOT,
    env: env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  server.stdout?.on('data', (d) => (output += d));
  server.stderr?.on('data', (d) => (output += d));
  for (let i = 0; i < 80; i += 1) {
    try {
      const y = await fetch(`${BASE}/robots.txt`);
      if (y.ok) return;
    } catch {
      /* not ready yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`The server did not start:\n${output}`);
}

async function stopServer(): Promise<void> {
  const s = server;
  server = null;
  if (!s || s.exitCode !== null) return;
  await new Promise<void>((resolve) => {
    s.once('exit', () => resolve());
    s.kill();
    setTimeout(resolve, 4000);
  });
  await new Promise((r) => setTimeout(r, 300));
}

function editor(args: string[], extraEnv: Record<string, string> = {}): { code: number; output: string } {
  const result = spawnSync(process.execPath, [path.join(ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs'), path.join(ROOT, 'scripts', 'editor.ts'), ...args], {
    cwd: ROOT,
    env: { ...process.env, CONTENT_DIR: CONTENT, DATA_DIR: DATA, SITE_MODE: 'preview', ...extraEnv },
    encoding: 'utf8',
  });
  return { code: result.status ?? -1, output: `${result.stdout}${result.stderr}` };
}

/* ----------------------------- Client ----------------------------- */

class Client {
  cookie = '';
  lastSetCookie = '';

  async request(routePath: string, options: { method?: string; body?: unknown; origin?: string | null; kind?: string; raw?: string; locale?: string; address?: string } = {}) {
    const extraHeaders: Record<string, string> = {};
    if (options.locale) extraHeaders['X-Locale'] = options.locale;
    if (options.address) extraHeaders['X-Forwarded-For'] = options.address;
    if (this.cookie) extraHeaders.Cookie = this.cookie;
    const method = options.method ?? 'GET';
    if (method !== 'GET') {
      if (options.origin !== null) extraHeaders.Origin = options.origin ?? BASE;
      extraHeaders['Content-Type'] = options.kind ?? 'application/json';
    }
    const reply = await fetch(`${BASE}${routePath}`, {
      method: method,
      headers: extraHeaders,
      body: method === 'GET' ? undefined : (options.raw ?? JSON.stringify(options.body ?? {})),
      redirect: 'manual',
    });
    for (const c of reply.headers.getSetCookie()) {
      this.lastSetCookie = c;
      const [pairs] = c.split(';');
      this.cookie = /Max-Age=0/.test(c) ? '' : pairs;
    }
    const text = await reply.text();
    let data: any = null;
    try {
      data = JSON.parse(text);
    } catch {
      /* an HTML reply */
    }
    return { status: reply.status, extraHeaders: reply.headers, text, data };
  }
}

function plainText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/g, ' ')
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

/** An interface text as it appears in plainText(). Reading it from the dictionary keeps these checks independent of wording. */
function ui(locale: Locale, pick: (s: Dictionary) => string, values: Record<string, string | number> = {}): string {
  return plainText(b(pick(dictionary(locale)), values)).trim();
}

const tr = (pick: (s: Dictionary) => string, values?: Record<string, string | number>) => ui('tr', pick, values);
const draftLabel = (id: string, locale: Locale = 'tr') => ui(locale, (s) => s.label.draft, { version: displayVersion(id) });
const signatures = (n: number) => tr((s) => plural('tr', n, s.signature.activeSignatures));

function metaContent(html: string, name: string): string | null {
  const e = new RegExp(`<meta[^>]+(?:property|name)="${name}"[^>]+content="([^"]*)"`).exec(html) ?? new RegExp(`<meta[^>]+content="([^"]*)"[^>]+(?:property|name)="${name}"`).exec(html);
  return e ? e[1] : null;
}

type PreviewConfig = { purposes: Record<string, { consentTextVersion: string }> };
const PREVIEW = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'data-processing.preview.json'), 'utf8')) as PreviewConfig;
const consentFor = (purpose: string) => ({ textVersion: PREVIEW.purposes[purpose].consentTextVersion });
const CONSENT = { signature: consentFor('signature'), reaction: consentFor('reaction'), suggestion: consentFor('suggestion'), comment: consentFor('comment') };

/** The current draft of the project, and the ids that the revision in section 14 gives it. */
const DRAFT = (JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'manifesto', 'meta.json'), 'utf8')) as { id: string }).id;
const TRIAL = DRAFT.replace(/-draft$/, '-trial');
const NEXT_DRAFT = '99.1-draft';
const NEXT_TRIAL = '99.1-trial';

const SLUGS = [
  'yazilim-emeginin-degeri',
  'yazilim-mesleginin-gelecegi',
  'verimlilik-hedefleri-ve-kazanimlarin-paylasimi',
  'is-yukunun-siniri-ve-dinlenme-hakki',
  'adil-ve-aciklanabilir-degerlendirme',
  'yeni-araclari-ogrenmek-icin-zaman-ve-erisim',
  'yazilim-egitiminin-degeri',
  'meslege-giris-ve-deneyim-kazanma',
  'donusum-kararlarinda-soz-hakki',
  'kalite-sorumlulugu-ve-karar-yetkisi',
  'mahremiyet',
  'acik-kaynak-ve-topluluk-emegi',
];

const RAW_SUGGESTION = 'Uzaktan çalışanların araç ve bağlantı giderleri de karşılanmalı; acceptance-test-raw-text-marker.';

/* ----------------------------- Scenario ----------------------------- */

async function run(): Promise<void> {
  await startServer();
  const digest0 = (JSON.parse(fs.readFileSync(path.join(CONTENT, 'manifesto', 'meta.json'), 'utf8')) as { contentHash: string }).contentHash;
  const a = new Client();

  section('1. Content: 12 principles, signature and commitment sections, draft label');
  {
    const home = await a.request('/');
    const text = plainText(home.text);
    check('home page returns 200', home.status === 200);
    check('all 12 principles are present with their permanent anchors', SLUGS.every((s) => home.text.includes(`id="${s}"`)));
    check('the individual signature section is present', text.includes('Bireysel imzamız') && text.includes('ekibimizle bir ilkeyi ve gündelik bir sorunu'));
    check('the company commitments section and its seven items are present', text.includes('Şirketlerin taahhütleri') && text.includes('misilleme korkusu olmadan') && text.includes('mentorluk zamanı ayırmak'));
    check('draft status and version label are visible', text.includes(draftLabel(DRAFT)));
    const innerPage = (await a.request('/ilkeler/verimlilik-hedefleri-ve-kazanimlarin-paylasimi')).text;
    check('an inner page offers the same principle in every other language', ['en', 'es', 'fr', 'nl', 'de'].every((d) => innerPage.includes(`href="/${d}/principles/verimlilik-hedefleri-ve-kazanimlarin-paylasimi"`)));
    check('the home page leads to reading, signing and proposing', text.includes(tr((s) => s.home.readManifesto)) && text.includes(tr((s) => s.home.signManifesto)) && text.includes(tr((s) => s.home.propose)));
    check('the trial version is clearly marked', text.includes(tr((s) => s.signature.trialNote)));
    check('the preview is closed to search indexing (meta robots)', (metaContent(home.text, 'robots') ?? '').includes('noindex'));
    check('without a public address only the link can be copied', text.includes(tr((s) => s.sharing.copyLink)) && !text.includes(tr((s) => s.sharing.shareOnX)));
    check('without a public address no og:url is produced', metaContent(home.text, 'og:url') === null);
    check('the page loads no script, style or font from another origin', !/(?:src|href)="https?:\/\/[^"]+\.(?:js|css|woff2?)/.test(home.text));
    const robots = await a.request('/robots.txt');
    check('robots.txt closes the whole site', /Disallow: \/\s*$/m.test(robots.text));
  }

  section('2. Principle addresses and 404');
  {
    const principle = await a.request('/ilkeler/mahremiyet');
    const text = plainText(principle.text);
    check('a principle page returns 200 with the full text', principle.status === 200 && text.includes('Mahremiyet') && text.includes('sürekli izlemek için kullanılmasına itiraz ediyoruz'));
    check('a principle page has sharing, a way to propose changes and a way back', text.includes(tr((s) => s.sharing.copyLink)) && text.includes(tr((s) => s.principle.proposeTitle)) && text.includes(tr((s) => s.principle.fullText)));
    const missing = await a.request('/ilkeler/boyle-bir-ilke-yok');
    check('an unknown principle address returns 404', missing.status === 404);
    const missingVersion = await a.request('/surumler/9.9-yok');
    check('an unknown version address returns 404', missingVersion.status === 404);
    const og = await fetch(`${BASE}/ilkeler/mahremiyet/opengraph-image`);
    const png = Buffer.from(await og.arrayBuffer());
    check('the principle Open Graph image is a 1200×630 PNG', og.headers.get('content-type') === 'image/png' && png.readUInt32BE(16) === 1200 && png.readUInt32BE(20) === 630);
  }

  section('3. News filter');
  {
    const newsItems = plainText((await a.request('/gundem?kind=news')).text);
    check('the kind filter shows news only', newsItems.includes(tr((s) => plural('tr', 2, s.news.result))) && newsItems.includes('SThree') && !newsItems.includes('curl'));
    const topic = plainText((await a.request('/gundem?topic=open-source')).text);
    check('the topic filter works', topic.includes(tr((s) => plural('tr', 1, s.news.result))) && topic.includes('curl'));
    const empty = plainText((await a.request('/gundem?kind=news&topic=open-source')).text);
    check('an empty result is reported in Turkish', empty.includes(tr((s) => s.news.empty)));
    const month = plainText((await a.request('/gundem?kind=research')).text);
    check('month precision of a date is kept (Ekim 2026)', month.includes('Ekim 2026') && !month.includes('1 Ekim 2026'));
  }

  section('4. Cache and indexing headers');
  {
    const participation = await a.request('/katilim');
    check('/katilim is never cached', (participation.extraHeaders.get('cache-control') ?? '').includes('no-store'));
    check('/katilim is closed to indexing', (participation.extraHeaders.get('x-robots-tag') ?? '').includes('noindex'));
    const status = await a.request('/api/status');
    check('API responses are never cached', (status.extraHeaders.get('cache-control') ?? '').includes('no-store'));
    check('a visitor who never took part gets no cookie', !a.cookie && status.data.participant === false);
  }

  section('4b. Locales: English, Spanish, French, Dutch, German');
  {
    for (const locale of ['en', 'es', 'fr', 'nl', 'de'] as const) {
      const page = await a.request(`/${locale}`);
      const text = plainText(page.text);
      const title = /^# (.+)$/m.exec(fs.readFileSync(path.join(CONTENT, 'manifesto', `${locale}.md`), 'utf8'))![1].trim();
      const interfaceTexts = [draftLabel(DRAFT, locale), ui(locale, (d) => d.home.readManifesto), ui(locale, (d) => d.home.statement), ui(locale, (d) => d.translation.note)];
      check(
        `/${locale}: interface and manifesto are in this language, with all 12 principles and the draft label`,
        page.status === 200 && page.text.includes(`<html lang="${locale}"`) && text.includes(title) && interfaceTexts.every((x) => text.includes(x)) && SLUGS.every((x) => page.text.includes(`id="${x}"`)),
        interfaceTexts.filter((x) => !text.includes(x)).join(' | '),
      );
    }
    const turkish = await a.request('/');
    check('the Turkish page is served without a prefix, with lang="tr" and no translation note', turkish.text.includes('<html lang="tr"') && !plainText(turkish.text).includes(tr((s) => s.translation.readTurkish)));
    const en = plainText((await a.request('/en')).text);
    check('a translated page says the Turkish text prevails', en.includes(ui('en', (s) => s.translation.note)) && en.includes(ui('en', (s) => s.translation.readTurkish)));
    check('no Turkish interface text is left in a translation', !en.includes(tr((s) => s.home.readManifesto)) && !en.includes(tr((s) => s.home.propose)) && !en.includes(tr((s) => s.signature.promise)));
    const trPrefixed = await a.request('/tr/gundem');
    check('a /tr-prefixed address redirects to the prefix-less permanent URL (308)', trPrefixed.status === 308 && (trPrefixed.extraHeaders.get('location') ?? '').endsWith('/gundem'));
    const principle = plainText((await a.request('/de/principles/mahremiyet')).text);
    check('a principle keeps the same slug in every locale (de)', principle.includes('Privatsphäre') && principle.includes(ui('de', (s) => s.principle.order, { no: 11, total: 12 })) && principle.includes(ui('de', (s) => s.comments.title)));
    const news = plainText((await a.request('/fr/news?kind=news')).text);
    check('news summaries and filters are translated (fr)', news.includes(ui('fr', (s) => plural('fr', 2, s.news.result))) && news.includes(ui('fr', (s) => s.news.kind)) && news.includes('SThree'));
    const month = plainText((await a.request('/es/news?kind=research')).text);
    check('dates follow the locale and keep month precision (es)', month.includes('octubre de 2026') && !month.includes('1 de octubre de 2026'));
    const dutchNotice = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'data-processing.preview.nl.json'), 'utf8')) as { purposes: Record<string, { description: string }> };
    const privacy = plainText((await a.request('/nl/privacy')).text);
    check('interface and content of the privacy notice are translated (nl)', [(s: Dictionary) => s.privacy.title, (s: Dictionary) => s.privacy.dataController, (s: Dictionary) => s.privacy.consentExplanation].every((x) => privacy.includes(ui('nl', x))) && privacy.includes(dutchNotice.purposes.signature.description));
    const sources = plainText((await a.request('/es/sources')).text);
    check('source notes are translated (es)', sources.includes(ui('es', (s) => s.site.sources)) && sources.includes('Resultado de investigación') && sources.includes('etnográfico de ocho meses'));
    const versions = plainText((await a.request('/en/versions')).text);
    check('the change history page is translated (en)', versions.includes(ui('en', (s) => s.versions.history)));
    const missing = await a.request('/en/boyle-bir-sayfa-yok');
    check('an unknown address returns 404 in that locale', missing.status === 404 && missing.text.includes(dictionary('en').notFound.title));
    check('an unknown locale prefix returns 404', (await a.request('/it')).status === 404);

    const german = await a.request('/api/signature', { method: 'POST', locale: 'de', body: { version: TRIAL, locale: 'de', digest: digest0 } });
    check('API error messages come back in the request locale (de)', german.status === 409 && /Version wurde geändert/.test(german.data.error));
    const record = JSON.parse(fs.readFileSync(path.join(DATA, 'trial-versions', TRIAL, 'version.json'), 'utf8')) as { translations?: Record<string, { contentHash: string }> };
    const enHash = record.translations?.en?.contentHash ?? '';
    check('the trial version carries immutable copies and hashes of the translations', ['en', 'es', 'fr', 'nl', 'de'].every((d) => !!record.translations?.[d]) && fs.existsSync(path.join(DATA, 'trial-versions', TRIAL, 'en.md')));
    const x = new Client();
    const withoutConsent = await x.request('/api/signature', { method: 'POST', locale: 'en', body: { version: TRIAL, locale: 'en', digest: enHash } });
    check('the consent error is translated too (en)', withoutConsent.status === 422 && /explicit consent/.test(withoutConsent.data.error));
    const withTurkishHash = await x.request('/api/signature', { method: 'POST', locale: 'en', body: { version: TRIAL, locale: 'en', digest: digest0, consent: CONSENT.signature } });
    check('when a translation was read, the signature is verified against its content hash (409)', withTurkishHash.status === 409);
    const signature = await x.request('/api/signature', { method: 'POST', locale: 'en', body: { version: TRIAL, locale: 'en', digest: enHash, consent: CONSENT.signature } });
    check('a visitor who read the English text signs the same version', signature.status === 200 && signature.data.count === 1);
    const own = await x.request('/api/participation');
    check('the record holds the hash of the text that was read', /^sha256:/.test(own.data.records.signatures[0]?.contentHash) && own.data.records.signatures[0].contentHash === enHash);
    check('signature and consent records carry the locale that was read', own.data.records.signatures[0]?.locale === 'en' && own.data.records.consents[0]?.locale === 'en');
    const undo = await x.request('/api/signature', { method: 'DELETE', body: { version: TRIAL } });
    check('a signature given on a translation can be withdrawn as well', undo.data.count === 0 && undo.data.identityDeleted === true);
  }

  section('5. Security: origin, size and input validation');
  {
    const foreign = await a.request('/api/signature', { method: 'POST', origin: 'https://baska-site.example', body: { version: TRIAL, digest: digest0, consent: CONSENT.signature } });
    check('a request from another origin is rejected (403)', foreign.status === 403);
    const withoutOrigin = await a.request('/api/signature', { method: 'POST', origin: null, body: { version: TRIAL, digest: digest0, consent: CONSENT.signature } });
    check('a request without origin information is rejected (403)', withoutOrigin.status === 403);
    const form = await a.request('/api/signature', { method: 'POST', kind: 'application/x-www-form-urlencoded', raw: `surum=${TRIAL}` });
    check('a non-JSON body is rejected (415)', form.status === 415);
    const large = await a.request('/api/suggestion', { method: 'POST', body: { text: 'x'.repeat(40_000) } });
    check('the request size limit is enforced (413)', large.status === 413);
    const wrongVersion = await a.request('/api/signature', { method: 'POST', body: { version: '../../etc', digest: digest0, consent: CONSENT.signature } });
    check('an invalid version value is rejected (409)', wrongVersion.status === 409 && wrongVersion.data.code === 'version-changed');
    const wrongHash = await a.request('/api/signature', { method: 'POST', body: { version: TRIAL, digest: 'sha256:0000', consent: CONSENT.signature } });
    check('a signature with a wrong content hash is rejected (409)', wrongHash.status === 409);
    const draftSignature = await a.request('/api/signature', { method: 'POST', body: { version: DRAFT, digest: digest0, consent: CONSENT.signature } });
    check('a draft version cannot be signed (409)', draftSignature.status === 409);
    const withoutConsent = await a.request('/api/signature', { method: 'POST', body: { version: TRIAL, digest: digest0 } });
    check('no signature is recorded without the explicit consent choice (422)', withoutConsent.status === 422 && withoutConsent.data.code === 'consent-required' && !a.cookie);
  }

  section('6. Trial signature and repeated submission');
  let recoveryCode = '';
  {
    const first = await a.request('/api/signature', { method: 'POST', body: { version: TRIAL, digest: digest0, consent: CONSENT.signature } });
    recoveryCode = first.data?.recoveryCode ?? '';
    check('the trial signature is recorded and the counter becomes 1', first.status === 200 && first.data.count === 1 && first.data.isNew === true);
    check('a recovery code of sufficient length is issued once', /^[0-9A-Z]{5}(-[0-9A-Z]{5}){4}$/.test(recoveryCode));
    check('the session cookie is set with HttpOnly and SameSite', /HttpOnly/i.test(a.lastSetCookie) && /SameSite=Lax/i.test(a.lastSetCookie));
    const duplicate = await a.request('/api/signature', { method: 'POST', body: { version: TRIAL, digest: digest0 } });
    check('a repeated submission creates no new record (single record)', duplicate.status === 200 && duplicate.data.isNew === false && duplicate.data.count === 1 && !duplicate.data.recoveryCode);
    const [p1, p2] = await Promise.all([
      a.request('/api/signature', { method: 'POST', body: { version: TRIAL, digest: digest0 } }),
      a.request('/api/signature', { method: 'POST', body: { version: TRIAL, digest: digest0 } }),
    ]);
    check('a concurrent double click also leaves a single record', p1.data.count === 1 && p2.data.count === 1);
    const page = plainText((await a.request(`/surumler/${TRIAL}`)).text);
    check('the version page shows the total and says that no names are shown', page.includes(signatures(1)) && page.includes(tr((s) => s.signature.promise)));
    const status = await a.request('/api/status');
    check('the browser sees its own signature state', status.data.signatures.includes(TRIAL));
  }

  section('7. Reactions: support and undo');
  {
    const invalid = await a.request('/api/reaction', { method: 'POST', body: { target: 'principle:uydurma', active: true, consent: CONSENT.reaction } });
    check('an invalid principle value is rejected (422)', invalid.status === 422);
    const give = await a.request('/api/reaction', { method: 'POST', body: { target: 'principle:privacy', active: true, consent: CONSENT.reaction } });
    check('support for a principle is recorded', give.status === 200 && give.data.count === 1);
    const signatureCount = await a.request('/api/signature', { method: 'POST', body: { version: TRIAL, digest: digest0 } });
    check('a reaction does not count as a signature', signatureCount.data.count === 1);
    const undo = await a.request('/api/reaction', { method: 'POST', body: { target: 'principle:privacy', active: false } });
    check('a reaction can be undone from the same browser', undo.status === 200 && undo.data.count === 0);
    const draft = await a.request('/api/reaction', { method: 'POST', body: { target: `draft:${DRAFT}`, active: true } });
    check('after the only reaction was undone the consent is asked again (422)', draft.status === 422 && draft.data.code === 'consent-required');
    const again = await a.request('/api/reaction', { method: 'POST', body: { target: `draft:${DRAFT}`, active: true, consent: CONSENT.reaction } });
    check('draft support is recorded', again.status === 200 && again.data.count === 1);
  }

  section('7b. Comments: consent, public list, latest three, own deletion');
  {
    const anon = new Client();
    const noConsent = await anon.request('/api/comment', { method: 'POST', body: { target: 'principle:privacy', text: 'Rıza vermeden yorum denemesi.' } });
    check('a comment without the separate consent choice is rejected (422, consent-required)', noConsent.status === 422 && noConsent.data.code === 'consent-required' && !anon.cookie);
    const link = await a.request('/api/comment', { method: 'POST', body: { target: 'principle:privacy', text: 'Şuraya bakın: https://ornek.invalid/spam', consent: CONSENT.comment } });
    check('a comment containing a link is rejected (422)', link.status === 422 && link.data.code === 'comment-links');
    const tooShort = await a.request('/api/comment', { method: 'POST', body: { target: 'principle:privacy', text: 'x', consent: CONSENT.comment } });
    const badTarget = await a.request('/api/comment', { method: 'POST', body: { target: 'principle:uydurma', text: 'Geçersiz hedef denemesi.', consent: CONSENT.comment } });
    check('a too-short comment and an invalid principle are rejected (422)', tooShort.status === 422 && badTarget.status === 422);

    const first = await a.request('/api/comment', { method: 'POST', body: { target: 'principle:privacy', text: 'Birinci deneme yorumu.', consent: CONSENT.comment } });
    check('a comment is published (201) and counted', first.status === 201 && first.data.count === 1 && first.data.comment.text === 'Birinci deneme yorumu.');
    const repeated = await a.request('/api/comment', { method: 'POST', body: { target: 'principle:privacy', text: 'Birinci deneme yorumu.' } });
    check('the same text from the same browser is not published twice', repeated.status === 200 && repeated.data.count === 1);
    for (const text of ['İkinci deneme yorumu.', 'Üçüncü deneme yorumu.', 'Dördüncü deneme yorumu.', 'Beşinci deneme yorumu.']) {
      await a.request('/api/comment', { method: 'POST', body: { target: 'principle:privacy', text } });
    }

    const publicList = await anon.request('/api/comment?target=principle:privacy');
    check('anyone can read the newest three comments; no author field is exposed', publicList.status === 200 && publicList.data.count === 5 && publicList.data.comments.length === 3 && publicList.data.comments[0].text === 'Beşinci deneme yorumu.' && publicList.data.comments.every((c: any) => Object.keys(c).sort().join() === 'created,id,locale,text'));

    const principlePage = plainText((await anon.request('/ilkeler/mahremiyet')).text);
    check('the principle page shows the newest three comments and a link to the rest', principlePage.includes('Beşinci deneme yorumu.') && principlePage.includes('Üçüncü deneme yorumu.') && !principlePage.includes('Birinci deneme yorumu.') && principlePage.includes(tr((s) => s.comments.viewAll, { n: 5 })));
    const everything = await anon.request('/api/comment?target=principle:privacy&all=1');
    check('all=1 returns every comment on the same API, newest first', everything.status === 200 && everything.data.comments.length === 5 && everything.data.comments[4].text === 'Birinci deneme yorumu.');
    check('there is no separate all-comments page', (await anon.request('/ilkeler/mahremiyet/comments')).status === 404);

    const mine = await a.request('/api/status');
    check('the author’s browser learns which comments are its own', mine.data.comments.length === 5);
    const strangerDelete = await anon.request('/api/comment', { method: 'DELETE', body: { id: first.data.comment.id } });
    check('another visitor cannot delete a comment (401, comment stays)', strangerDelete.status === 401 && (await anon.request('/api/comment?target=principle:privacy')).data.count === 5);
    const own = await a.request('/api/comment', { method: 'DELETE', body: { id: first.data.comment.id } });
    check('the author can delete their own comment', own.status === 200 && own.data.removed === true && own.data.count === 4);
    const records = await a.request('/api/participation');
    check('own comments are part of the personal data download', records.data.records.comments.length === 4);
  }

  section('8. Suggestions: empty/invalid form, record, double submission');
  let suggestionId = '';
  {
    const empty = await a.request('/api/suggestion', { method: 'POST', body: { kind: 'new-principle', version: DRAFT, idempotencyKey: 'acceptance-key-0001', consent: CONSENT.suggestion } });
    check('an empty form is rejected with the field name (422)', empty.status === 422 && empty.data.field === 'title' && /Önerilen başlık/.test(empty.data.error));
    const compact = await a.request('/api/suggestion', { method: 'POST', body: { kind: 'feedback', version: DRAFT, text: 'kısa', idempotencyKey: 'acceptance-key-0002', consent: CONSENT.suggestion } });
    check('a text that is too short is rejected (422)', compact.status === 422 && /en az 10 karakter/.test(compact.data.error));
    const withoutPrinciple = await a.request('/api/suggestion', {
      method: 'POST',
      body: { kind: 'improve-principle', version: DRAFT, text: 'Bu maddeye bir cümle eklenmeli.', rationale: 'Çünkü kapsam eksik kalıyor.', idempotencyKey: 'acceptance-key-0003', consent: CONSENT.suggestion },
    });
    check('"improve a principle" requires a principle (422)', withoutPrinciple.status === 422);
    const body = {
      kind: 'improve-principle',
      principle: 'privacy',
      version: DRAFT,
      text: RAW_SUGGESTION,
      rationale: 'Evden çalışanlar bu giderleri kendi bütçesinden karşılıyor.',
      idempotencyKey: 'acceptance-key-0004',
      consent: CONSENT.suggestion,
    };
    const first = await a.request('/api/suggestion', { method: 'POST', body });
    suggestionId = first.data?.suggestion?.id ?? '';
    check('a suggestion is recorded as "under review" with the version that was read', first.status === 201 && first.data.suggestion.status === 'under-review' && first.data.suggestion.version === DRAFT);
    const duplicate = await a.request('/api/suggestion', { method: 'POST', body });
    const otherKey = await a.request('/api/suggestion', { method: 'POST', body: { ...body, idempotencyKey: 'acceptance-key-0005' } });
    const record = await a.request('/api/participation');
    check('a repeated submission and identical content do not duplicate the suggestion', duplicate.data.isNew === false && otherKey.data.isNew === false && record.data.records.suggestions.length === 1);
    const feedback = await a.request('/api/suggestion', {
      method: 'POST',
      body: { kind: 'feedback', principle: 'open-source', version: DRAFT, text: 'Bakım emeğine ayrılan zaman görünür kılınmalı.', idempotencyKey: 'acceptance-key-0006' },
    });
    check('feedback linked to a principle is recorded', feedback.status === 201 && feedback.data.suggestion.principle === 'open-source');
    const edit = await a.request(`/api/suggestion/${feedback.data.suggestion.id}`, { method: 'PATCH', body: { text: 'Bakım emeğine ayrılan zaman planlarda görünür kılınmalı.' } });
    check('the author can correct a submission that has not been reviewed', edit.status === 200 && edit.data.suggestion.text.includes('planlarda'));
  }

  section('9. Access from another session with the recovery code');
  const c = new Client();
  {
    const wrong = await c.request('/api/recovery', { method: 'POST', body: { code: 'AAAAA-BBBBB-CCCCC-DDDDD-EEEEE' } });
    check('a wrong code reveals nothing about existing records (404, generic message)', wrong.status === 404 && !c.cookie && /eşleşen bir kayıt bulunamadı/.test(wrong.data.error));
    const get = await c.request(`/api/recovery?kod=${encodeURIComponent('AAAAA-BBBBB-CCCCC-DDDDD-EEEEE')}`);
    check('the recovery code is not accepted in a URL (GET)', get.status === 405);
    const correct = await c.request('/api/recovery', { method: 'POST', body: { code: recoveryCode.toLowerCase().replace(/-/g, ' ') } });
    check('the right code opens a new session via POST', correct.status === 200 && !!c.cookie && !JSON.stringify(correct.data).includes(recoveryCode));
    const record = await c.request('/api/participation');
    check('the other session sees only its own records', record.data.participant && record.data.records.signatures[0]?.version === TRIAL && record.data.records.suggestions.length === 2);
    const download = await c.request('/api/participation?download=1');
    check('the data can be downloaded as a JSON file', (download.extraHeaders.get('content-disposition') ?? '').includes('my-participation-data.json') && download.data.records.signatures.length === 1);
    check('the export contains neither the recovery code nor the session token', !download.text.includes(recoveryCode) && !download.text.includes(c.cookie.split('=')[1]));
    const database = fs.readFileSync(path.join(DATA, 'preview-trial.sqlite')).toString('latin1') + (fs.existsSync(path.join(DATA, 'onizleme-trial.sqlite-wal')) ? fs.readFileSync(path.join(DATA, 'onizleme-trial.sqlite-wal')).toString('latin1') : '');
    check('recovery code and session token are not stored in plain text in the database', !database.includes(recoveryCode.replace(/-/g, '')) && !database.includes(a.cookie.split('=')[1]));
    check('trial records are kept in a file separate from the live database', fs.existsSync(path.join(DATA, 'preview-trial.sqlite')) && !fs.existsSync(path.join(DATA, 'manifesto.sqlite')));
  }

  section('10. Unauthorised access to records');
  const d = new Client();
  {
    const empty = await d.request('/api/participation');
    check('a visitor without a session sees no records', empty.data.participant === false);
    const deleteWithoutSession = await d.request(`/api/suggestion/${suggestionId}`, { method: 'DELETE' });
    check('deleting without a session is rejected (401)', deleteWithoutSession.status === 401);
    await d.request('/api/reaction', { method: 'POST', body: { target: 'principle:labour-value', active: true, consent: CONSENT.reaction } });
    const otherDelete = await d.request(`/api/suggestion/${suggestionId}`, { method: 'DELETE' });
    const otherEdit = await d.request(`/api/suggestion/${suggestionId}`, { method: 'PATCH', body: { text: 'Başkasının önerisini değiştirme denemesi.', rationale: 'Yetkisiz deneme gerekçesi.' } });
    const nonexistent = await d.request('/api/suggestion/hic-olmayan-kimlik', { method: 'DELETE' });
    check('a suggestion of another participant cannot be deleted or changed (404)', otherDelete.status === 404 && otherEdit.status === 404);
    check('a record of another participant and a missing record get the same reply', otherDelete.text === nonexistent.text);
    const otherSignature = await d.request('/api/signature', { method: 'DELETE', body: { version: TRIAL } });
    check('a signature of another participant cannot be withdrawn (counter unchanged)', otherSignature.data.count === 1);
    const record = await a.request('/api/participation');
    check('the records of the real owner are still in place', record.data.records.suggestions.some((o: any) => o.id === suggestionId && o.text === RAW_SUGGESTION));
    const dRecords = await d.request('/api/participation');
    check('the other participant sees only their own record', dRecords.data.records.suggestions.length === 0 && dRecords.data.records.signatures.length === 0 && dRecords.data.records.reactions.length === 1);
  }

  section('11. Editor: reasoned decision');
  {
    const list = editor(['suggestion', 'list']);
    check('the editor lists suggestions; the list contains no raw text', list.code === 0 && list.output.includes(suggestionId) && !list.output.includes('acceptance-test-raw-text-marker'));
    const show = editor(['suggestion', 'show', suggestionId.slice(0, 8)]);
    check('the editor sees the raw text only through the local CLI', show.code === 0 && show.output.includes('acceptance-test-raw-text-marker'));
    const withoutRationale = editor(['suggestion', 'status', suggestionId, 'accepted']);
    check('a decision cannot be made without a rationale', withoutRationale.code !== 0);
    editor(['suggestion', 'status', suggestionId, 'in-consideration']);
    const interim = await a.request('/api/participation');
    check('the "in consideration" status is visible to the author', interim.data.records.suggestions.find((o: any) => o.id === suggestionId)?.status === 'in-consideration');
    const decision = editor(['suggestion', 'status', suggestionId, 'accepted', '--rationale', 'Araç giderleri öğrenme ve erişim ilkesiyle birlikte ele alınacak.']);
    const end = await a.request('/api/participation');
    const o = end.data.records.suggestions.find((x: any) => x.id === suggestionId);
    check('the reasoned decision appears on the private screen of the author', decision.code === 0 && o?.status === 'accepted' && o?.editorNote.includes('Araç giderleri'));
    const edit = await a.request(`/api/suggestion/${suggestionId}`, { method: 'PATCH', body: { text: 'Karardan sonra değiştirme denemesi metni.', rationale: 'Karardan sonra gerekçe denemesi.' } });
    check('a suggestion under review can no longer be corrected (409)', edit.status === 409, `${edit.status} ${edit.text.slice(0, 200)}`);
    const textUnchanged = plainText((await a.request('/')).text);
    check('accepting a suggestion does not change the manifesto text', textUnchanged.includes(draftLabel(DRAFT)) && !textUnchanged.includes('acceptance-test-raw-text-marker'));
  }

  section('12. Rate limiting');
  {
    const g = new Client();
    const statuses: number[] = [];
    for (let i = 0; i < 8; i += 1) statuses.push((await g.request('/api/recovery', { method: 'POST', body: { code: `AAAAA-BBBBB-CCCCC-DDDDD-EEEE${i}` } })).status);
    check('recovery code attempts are limited (429)', statuses.includes(429) && statuses[0] === 404, statuses.join(','));
  }

  section('13. Records survive a server restart');
  {
    await stopServer();
    await startServer();
    const record = await a.request('/api/participation');
    check('session and records are still there after a restart', record.data.participant === true && record.data.records.signatures.length === 1 && record.data.records.suggestions.length === 2);
    const page = plainText((await a.request(`/surumler/${TRIAL}`)).text);
    check('the signature counter is preserved', page.includes(signatures(1)));
    const reaction = await a.request('/api/status');
    check('the reaction record is preserved', reaction.data.reactions.includes(`draft:${DRAFT}`));
  }

  section('14. Text revision and a new version');
  {
    const mdPath = path.join(CONTENT, 'manifesto', 'tr.md');
    const oldSentence = 'Hangi araçların kullanılabileceği ve hassas bilgilerin yapay zeka araçlarıyla nasıl paylaşılabileceği önceden belirlenmeli ve çalışanlara duyurulmalı.';
    const newSentence = `${oldSentence} Uzaktan çalışmada kullanılan araçların giderleri de bu kapsamda ele alınmalı.`;
    const md = fs.readFileSync(mdPath, 'utf8');
    fs.writeFileSync(mdPath, md.replace(oldSentence, newSentence));
    const interim = plainText((await a.request('/')).text);
    check('a text changed without a new id closes signing and warns the editor', interim.includes(tr((s) => s.home.editorWarning)) && !interim.includes(tr((s) => s.home.signManifesto)));

    const unchecked = editor(['draft', 'seal', NEXT_DRAFT, '--summary', 'Mahremiyet ilkesine uzaktan çalışma araçlarının giderleri eklendi.']);
    check('nothing is published before the re-identification check is confirmed', unchecked.code !== 0 && unchecked.output.includes('Re-identification'));
    const withEmail = editor(['draft', 'seal', NEXT_DRAFT, '--summary', 'Öneren kişi: ayse@ornek-sirket.com, Acme ekibi.', '--reviewed']);
    check('a note containing personal data is rejected', withEmail.code !== 0 && withEmail.output.includes('email address'));
    const withId = editor(['draft', 'seal', NEXT_DRAFT, '--summary', `Gönderi ${suggestionId} doğrultusunda metin değişti.`, '--reviewed']);
    check('a note containing a submission id is rejected', withId.code !== 0 && withId.output.includes('submission id'));
    const seal = editor(['draft', 'seal', NEXT_DRAFT, '--summary', 'Mahremiyet ilkesine uzaktan çalışma araçlarının giderleri eklendi.', '--principle', 'privacy', '--reviewed']);
    check('the editor assigns the new version id', seal.code === 0, seal.output);
    const implemented = editor(['suggestion', 'implemented', suggestionId, '--version', NEXT_DRAFT]);
    check('the editor links the suggestion to the version it landed in', implemented.code === 0, implemented.output);

    const home = await a.request('/');
    const text = plainText(home.text);
    check('the home page shows the new version and the revised text', text.includes(draftLabel(NEXT_DRAFT)) && text.includes('Uzaktan çalışmada kullanılan araçların giderleri'));
    check('a new trial version is opened', text.includes(tr((s) => s.signature.declaration, { version: displayVersion(NEXT_TRIAL) })));
    const isNew = plainText((await a.request(`/surumler/${NEXT_TRIAL}`)).text);
    check('old signatures do not appear on the new version (0 signatures)', isNew.includes(tr((s) => s.signature.zero)));
    const status = await a.request('/api/status');
    check('the earlier signature is not carried over to the new version', status.data.signatures.includes(TRIAL) && !status.data.signatures.includes(NEXT_TRIAL));
    const stale = await a.request(`/surumler/${TRIAL}`);
    const oldText = plainText(stale.text);
    check('the old text opens at its permanent address in the archive', stale.status === 200 && oldText.includes(oldSentence) && !oldText.includes('Uzaktan çalışmada kullanılan'));
    check('the old version is closed for signature and keeps its own counter', oldText.includes(tr((s) => s.versions.statusTrialClosed)) && !oldText.includes(tr((s) => s.signature.declaration, { version: displayVersion(TRIAL) })));
    const oldDraft = await a.request(`/surumler/${DRAFT}`);
    check('the previous draft can be read from the archive too', oldDraft.status === 200 && !plainText(oldDraft.text).includes('Uzaktan çalışmada kullanılan'));
    const oldSignature = await new Client().request('/api/signature', { method: 'POST', body: { version: TRIAL, digest: digest0, consent: CONSENT.signature } });
    check('signing a closed version points to the new text (409)', oldSignature.status === 409 && oldSignature.data.current?.id === NEXT_TRIAL);
    const newWithOldHash = await new Client().request('/api/signature', { method: 'POST', body: { version: NEXT_TRIAL, digest: digest0, consent: CONSENT.signature } });
    check('the new version cannot be signed with the old content hash (409)', newWithOldHash.status === 409);

    const versions = await a.request('/surumler');
    const versionText = plainText(versions.text);
    check('the change history shows date, version, principle and the editor note', versionText.includes(displayVersion(NEXT_DRAFT)) && versionText.includes('11. Mahremiyet') && versionText.includes('uzaktan çalışma araçlarının giderleri eklendi'));
    check(
      'the history contains no raw suggestion text, rationale or submission id',
      !versions.text.includes('acceptance-test-raw-text-marker') && !versions.text.includes('kendi bütçesinden') && !versions.text.includes(suggestionId),
    );
    const privateView = await a.request('/api/participation');
    check('the author sees in which version their suggestion landed', privateView.data.records.suggestions.find((x: any) => x.id === suggestionId)?.implementedIn === NEXT_DRAFT);
    const principle = plainText((await a.request('/ilkeler/mahremiyet')).text);
    check('the principle address keeps working after the text changes', principle.includes('Uzaktan çalışmada kullanılan araçların giderleri'));

    // The Turkish text changed; the translations have not been updated yet.
    const staleTranslation = plainText((await a.request('/en')).text);
    check('a translation that was not updated is shown as stale and signing closes in that locale', staleTranslation.includes(ui('en', (s) => s.translation.stale)) && staleTranslation.includes(ui('en', (s) => s.translation.signingClosed)));
    const staleLocaleSignature = await new Client().request('/api/signature', { method: 'POST', locale: 'en', body: { version: NEXT_TRIAL, locale: 'en', digest: digest0, consent: CONSENT.signature } });
    check('signing in a locale with a stale translation is rejected and points to the Turkish text (409)', staleLocaleSignature.status === 409 && staleLocaleSignature.data.code === 'translation-stale' && staleLocaleSignature.data.current?.address === `/surumler/${NEXT_TRIAL}`);
    const enPath = path.join(CONTENT, 'manifesto', 'en.md');
    const enOld = 'The tools that may be used and how sensitive information may be shared with AI tools should be defined in advance and communicated to workers.';
    fs.writeFileSync(enPath, fs.readFileSync(enPath, 'utf8').replace(enOld, `${enOld} The costs of tools used for remote work should be addressed in this context as well.`));
    const unapproved = plainText((await a.request('/en')).text);
    check('a translation edited without approval stays closed for signature', unapproved.includes(ui('en', (s) => s.translation.signingClosed)));
    const approval = editor(['translation', 'approve', 'en']);
    check('the editor approves the translation against the current Turkish text', approval.code === 0 && approval.output.includes('en'), approval.output);
    const currentTranslation = plainText((await a.request('/en')).text);
    check('an approved translation counts as current and is added to the trial version', currentTranslation.includes(ui('en', (s) => s.translation.note)) && currentTranslation.includes('tools used for remote work') && currentTranslation.includes(ui('en', (s) => s.home.signManifesto)));
    const germanStill = plainText((await a.request('/de')).text);
    check('locales that were not approved stay stale', germanStill.includes(ui('de', (s) => s.translation.stale)));
    const oldVersionEn = plainText((await a.request(`/en/versions/${TRIAL}`)).text);
    check('the translation of the old version stays unchanged in the archive', oldVersionEn.includes(enOld) && !oldVersionEn.includes('tools used for remote work'));
  }

  section('15. Withdrawing a signature and erasure');
  {
    const newHash = (JSON.parse(fs.readFileSync(path.join(CONTENT, 'manifesto', 'meta.json'), 'utf8')) as { contentHash: string }).contentHash;
    const undo = await a.request('/api/signature', { method: 'DELETE', body: { version: TRIAL } });
    check('withdrawing a signature lowers the counter', undo.status === 200 && undo.data.count === 0 && undo.data.identityDeleted === false);
    const cSees = await c.request('/api/participation');
    check('the withdrawn signature is gone in the other session too', cSees.data.records.signatures.length === 0);
    const e = new Client();
    const signature = await e.request('/api/signature', { method: 'POST', body: { version: NEXT_TRIAL, digest: newHash, consent: CONSENT.signature } });
    const eCode = signature.data.recoveryCode as string;
    check('the new text is signed in a separate action', signature.status === 200 && signature.data.count === 1);
    const eWithdraw = await e.request('/api/signature', { method: 'DELETE', body: { version: NEXT_TRIAL } });
    check('when the only record is withdrawn the personal record is deleted and the cookie cleared', eWithdraw.data.identityDeleted === true && eWithdraw.data.count === 0 && !e.cookie && /Max-Age=0/.test(e.lastSetCookie));
    const eRecovery = await new Client().request('/api/recovery', { method: 'POST', body: { code: eCode } });
    check('the recovery code of a deleted record no longer works', eRecovery.status === 404);
    const deleteAllReply = await a.request('/api/participation', { method: 'DELETE' });
    const after = await c.request('/api/participation');
    check('"delete all my records" removes the records in every session', deleteAllReply.data.deleted === true && after.data.participant === false);
    const total = editor(['status']);
    check('the editor output gives totals only', /suggestion\s+0/.test(total.output) && /signature\s+0/.test(total.output));
  }

  section('16. Retention purge and restoring a backup');
  {
    const f = new Client();
    const newHash = (JSON.parse(fs.readFileSync(path.join(CONTENT, 'manifesto', 'meta.json'), 'utf8')) as { contentHash: string }).contentHash;
    await f.request('/api/signature', { method: 'POST', body: { version: NEXT_TRIAL, digest: newHash, consent: CONSENT.signature } });
    await stopServer();
    const backup = path.join(TMP, 'yedek');
    fs.mkdirSync(backup);
    const fileList = fs.readdirSync(DATA).filter((name) => name.startsWith('preview-trial.sqlite'));
    for (const name of fileList) fs.copyFileSync(path.join(DATA, name), path.join(backup, name));
    await startServer();
    const remove = await f.request('/api/participation', { method: 'DELETE' });
    check('the record is deleted (after the backup was taken)', remove.data.deleted === true);
    await stopServer();
    for (const name of fs.readdirSync(DATA).filter((x) => x.startsWith('preview-trial.sqlite'))) fs.rmSync(path.join(DATA, name));
    for (const name of fileList) fs.copyFileSync(path.join(backup, name), path.join(DATA, name));
    const before = editor(['status']);
    const apply = editor(['after-restore']);
    const after = editor(['status']);
    check('a deleted record that came back with a backup is deleted again by the operations step', /signature\s+1/.test(before.output) && apply.code === 0 && /signature\s+0/.test(after.output), apply.output);
    const dryRun = editor(['purge', '--dry-run']);
    check('the retention purge command works', dryRun.code === 0 && dryRun.output.includes('Dry run'));
  }

  section('17. Sharing and metadata with a public address configured');
  {
    await startServer({ PUBLIC_SITE_URL: 'https://manifesto.ornek-yayin.org/' });
    const home = await a.request('/');
    check('og:url and canonical use the public address', (metaContent(home.text, 'og:url') ?? '').replace(/\/$/, '') === 'https://manifesto.ornek-yayin.org' && /<link rel="canonical" href="https:\/\/manifesto\.ornek-yayin\.org\/?"/.test(home.text));
    check('og:image is produced with the public address', /^https:\/\/manifesto\.ornek-yayin\.org\/(tr\/)?opengraph-image/.test(metaContent(home.text, 'og:image') ?? ''));
    check('og:title and description are derived from the text', (metaContent(home.text, 'og:title') ?? '').includes('Yazılım Emeği Manifestosu') && (metaContent(home.text, 'og:description') ?? '').includes('adil çalışma koşullarıyla'));
    const principle = await a.request('/ilkeler/mahremiyet');
    const principleText = plainText(principle.text);
    check('a principle page reports its own address as og:url', metaContent(principle.text, 'og:url') === 'https://manifesto.ornek-yayin.org/ilkeler/mahremiyet');
    check('with a public address the share buttons appear', principleText.includes(tr((s) => s.sharing.shareOnX)) && principleText.includes(tr((s) => s.sharing.shareOnLinkedIn)));
    check('no local address appears in the share data', !principle.text.includes('127.0.0.1') && !/localhost:\d+/.test(principle.text));
    check('the draft stays closed to indexing even with an address configured', (metaContent(home.text, 'robots') ?? '').includes('noindex'));
    check(
      'hreflang links are produced for all six languages and x-default',
      ['en', 'es', 'fr', 'nl', 'de', 'tr', 'x-default'].every((d) => new RegExp(`<link rel="alternate" hrefLang="${d}" href="https://manifesto\\.ornek-yayin\\.org`, 'i').test(home.text)),
    );
    const enPrinciple = await a.request('/en/principles/mahremiyet');
    check(
      'a translated page is shared in its own language (og:url, og:locale, title)',
      metaContent(enPrinciple.text, 'og:url') === 'https://manifesto.ornek-yayin.org/en/principles/mahremiyet' &&
        metaContent(enPrinciple.text, 'og:locale') === 'en_GB' &&
        (metaContent(enPrinciple.text, 'og:title') ?? '').includes('Privacy') &&
        plainText(enPrinciple.text).includes(ui('en', (s) => s.sharing.shareOnX)),
    );
    const ogEnglish = await fetch(`${BASE}/en/principles/mahremiyet/opengraph-image`);
    check('an Open Graph image is produced for a translation', ogEnglish.status === 200 && ogEnglish.headers.get('content-type') === 'image/png');
    await stopServer();

    await startServer({ PUBLIC_SITE_URL: 'http://localhost:3000' });
    const local = await a.request('/');
    check('a local or non-HTTPS address is not accepted as a share address', metaContent(local.text, 'og:url') === null && !plainText(local.text).includes(tr((s) => s.sharing.shareOnX)));
    await stopServer();

    await startServer({ PUBLIC_SITE_URL: 'https://manifesto.ornek-yayin.org', SEARCH_INDEXING: 'on', SITE_LOCALES: 'tr,en' });
    const open = await a.request('/');
    const robots = await a.request('/robots.txt');
    const participation = await a.request('/katilim');
    check('indexing is only opened by the explicit setting', (metaContent(open.text, 'robots') ?? '').includes('index') && !(metaContent(open.text, 'robots') ?? '').includes('noindex'));
    check('SITE_LOCALES publishes only the selected locales', (await a.request('/en')).status === 200 && (await a.request('/de')).status === 404 && !/hrefLang="de"/i.test(open.text) && /Disallow: \/en\/participate/.test(robots.text));
    check('record management is closed to indexing in every case', /Disallow: \/katilim/.test(robots.text) && (metaContent(participation.text, 'robots') ?? '').includes('noindex'));
    await stopServer();
  }

  section('18. Live mode: data collection closed while configuration is incomplete');
  {
    const emptyConfigDir = path.join(TMP, 'ayar-bos');
    const liveDataDir = path.join(TMP, 'data-canli');
    fs.mkdirSync(emptyConfigDir);
    const env = { SITE_MODE: 'live', CONFIG_DIR: emptyConfigDir, DATA_DIR: liveDataDir };
    await startServer(env);
    const z = new Client();
    const home = await z.request('/');
    const text = plainText(home.text);
    check('reading works; no trial version and no preview banner', home.status === 200 && SLUGS.every((s) => home.text.includes(`id="${s}"`)) && !text.includes(tr((s) => s.signature.trialNote)) && !text.includes(tr((s) => s.site.previewBanner)));
    check('news and sharing keep working', (await z.request('/gundem')).status === 200 && text.includes(tr((s) => s.sharing.copyLink)));
    check('there is no trial version in live mode', (await z.request(`/surumler/${NEXT_TRIAL}`)).status === 404);
    const newHash = (JSON.parse(fs.readFileSync(path.join(CONTENT, 'manifesto', 'meta.json'), 'utf8')) as { contentHash: string }).contentHash;
    const signature = await z.request('/api/signature', { method: 'POST', body: { version: NEXT_DRAFT, digest: newHash, consent: CONSENT.signature } });
    const reaction = await z.request('/api/reaction', { method: 'POST', body: { target: 'principle:privacy', active: true, consent: CONSENT.reaction } });
    const suggestion = await z.request('/api/suggestion', { method: 'POST', body: { kind: 'feedback', version: NEXT_DRAFT, text: 'Canlıda eksik ayarla gönderim denemesi.', idempotencyKey: 'acceptance-key-canli-1', consent: CONSENT.suggestion } });
    check('signature, reaction and suggestion are rejected while configuration is incomplete (503)', signature.status === 503 && reaction.status === 503 && suggestion.status === 503 && !z.cookie);
    const privacy = plainText((await z.request('/gizlilik')).text);
    check('the privacy page says that collection is closed', privacy.includes(tr((s) => s.privacy.closed)));
    const status = editor(['status'], env);
    check('no personal record is created in the live database', /participant\s+0/.test(status.output) && status.output.includes('CLOSED'));
    await stopServer();

    // Complete configuration + a version opened by the editor: signing is enabled for that version only.
    const fullConfigDir = path.join(TMP, 'ayar-tam');
    fs.mkdirSync(fullConfigDir);
    const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'data-processing.preview.json'), 'utf8'));
    fs.writeFileSync(path.join(fullConfigDir, 'data-processing.json'), JSON.stringify({ ...sample, synthetic: false, approval: { controllerApproved: true, approvedBy: 'Acceptance test', date: '2026-11-12' } }));
    const fullEnv = { ...env, CONFIG_DIR: fullConfigDir };
    await startServer(fullEnv);
    const before = await z.request('/api/signature', { method: 'POST', body: { version: NEXT_DRAFT, digest: newHash, consent: CONSENT.signature } });
    check('no version can be signed before the editor opens one (409)', before.status === 409 && !plainText((await z.request('/')).text).includes(tr((s) => s.home.signManifesto)));
    const openDatabase = editor(['version', 'open', '1.0', '--summary', 'İlk sürüm imzaya açıldı.', '--reviewed'], fullEnv);
    check('the editor explicitly opens a version for signature', openDatabase.code === 0, openDatabase.output);
    const openHome = plainText((await z.request('/')).text);
    check('an open version shows "sign this version" and the total', openHome.includes(tr((s) => s.label.openForSignature, { version: '1.0' })) && openHome.includes(tr((s) => s.home.signManifesto)) && openHome.includes(tr((s) => s.signature.zero)));
    const liveSignature = await z.request('/api/signature', { method: 'POST', body: { version: '1.0', digest: newHash, consent: CONSENT.signature } });
    check('the opened version can be signed', liveSignature.status === 200 && liveSignature.data.count === 1);
    check('the live record is written to a separate database', fs.existsSync(path.join(liveDataDir, 'manifesto.sqlite')) && !fs.existsSync(path.join(liveDataDir, 'preview-trial.sqlite')));
    const unfinished = await new Client().request('/api/signature', { method: 'POST', body: { version: '1.0', digest: newHash, consent: CONSENT.signature }, locale: 'en' });
    check('live: a language without its own notice accepts no records (503) and shows no sign button', unfinished.status === 503 && !plainText((await z.request('/en')).text).includes(dictionary('en').home.signManifesto));
    const versionList = plainText((await z.request('/surumler')).text);
    check('live: the version list shows published versions only, no drafts', versionList.includes(tr((s) => s.versions.version, { version: '1.0' })) && !versionList.includes(tr((s) => s.versions.statusCurrentDraft)) && !versionList.includes(tr((s) => s.versions.statusPreviousDraft)) && !versionList.includes('uzaktan çalışma araçlarının giderleri eklendi'));
    check('live: an old draft has no public address', (await z.request(`/surumler/${DRAFT}`)).status === 404);
    check('the change note is translated (en)', plainText((await z.request('/en/versions')).text).includes('The first version was opened for signature.'));
    editor(['version', 'close', '1.0'], fullEnv);
    const closedHome = plainText((await z.request('/')).text);
    check('after closing, the home page says that signing is closed (not "not opened yet") and keeps the count', closedHome.includes(tr((s) => s.signature.closedTitle)) && !closedHome.includes(tr((s) => s.home.notOpenedTitle)) && closedHome.includes(plural('tr', 1, dictionary('tr').signature.activeSignatures).replace(/<[^>]+>/g, '')));
    const closed = await new Client().request('/api/signature', { method: 'POST', body: { version: '1.0', digest: newHash, consent: CONSENT.signature } });
    const archive = await z.request('/surumler/1.0');
    check('a closed version cannot be signed and its text stays in the archive', closed.status === 409 && archive.status === 200 && plainText(archive.text).includes(tr((s) => s.versions.closed)), `${closed.status} ${archive.status} ${JSON.stringify(closed.data)}`);
    fs.writeFileSync(path.join(fullConfigDir, 'data-processing.json'), JSON.stringify({ ...sample, synthetic: false, approval: { controllerApproved: false, approvedBy: '', date: '' } }));
    const keptNotice = plainText((await z.request('/gizlilik')).text);
    check('without approval the notice stays readable for people whose records are kept', keptNotice.includes(tr((s) => s.privacy.closed)) && keptNotice.includes(tr((s) => s.privacy.b7)) && keptNotice.includes(sample.purposes.signature.name));
    await stopServer();
  }
}

/* ------------------------------------------------------------------ */
/* BACKEND: API, editor tool and operations. Nothing below reads page   */
/* texts, so it keeps passing when the interface wording changes.       */
/* ------------------------------------------------------------------ */

type Row = Record<string, any>;

async function sql(file: string, body: (database: import('node:sqlite').DatabaseSync) => void): Promise<void> {
  const { DatabaseSync } = await import('node:sqlite');
  const database = new DatabaseSync(file);
  try {
    database.exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON');
    body(database);
  } finally {
    database.close();
  }
}

type FakeIssue = { number: number; node_id: string; title: string; body: string; labels: string[]; state: string };

/** The few GitHub endpoints the site uses, on this machine. "mode" makes them fail in the ways the real ones can. */
async function fakeGitHub() {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs1', format: 'pem' } });
  const github = {
    mode: 'ok' as 'ok' | 'down' | 'cut' | 'slow' | 'no-delete',
    issues: new Map<number, FakeIssue>(),
    created: [] as string[],
    creating: false,
    valid: true,
    url: '',
    credentials: { appId: '123', installationId: '456', privateKey },
    close: () => server.close(),
  };
  let last = 0;
  const server = http.createServer(async (request, response) => {
    let raw = '';
    for await (const part of request) raw += part;
    const body = raw ? JSON.parse(raw) : {};
    const reply = (status: number, data?: unknown) => response.writeHead(status, { 'Content-Type': 'application/json' }).end(data === undefined ? '' : JSON.stringify(data));
    if (github.mode === 'down') return void reply(503, {});
    const token = (request.headers.authorization ?? '').replace('Bearer ', '');
    if (request.url === '/app/installations/456/access_tokens') {
      const [head, claims, signature] = token.split('.');
      github.valid &&= createVerify('RSA-SHA256').update(`${head}.${claims}`).verify(publicKey, signature, 'base64url') && JSON.stringify(body) === '{"repositories":["manifesto"],"permissions":{"issues":"write"}}';
      return void reply(201, { token: 'installation-token', expires_at: new Date(Date.now() + 3_600_000).toISOString() });
    }
    github.valid &&= token === 'installation-token';
    const number = Number(/^\/repos\/ornek\/manifesto\/issues\/(\d+)$/.exec(request.url ?? '')?.[1]);
    const issue = github.issues.get(number);
    if (request.url === '/graphql') {
      if (github.mode === 'no-delete') return void reply(200, { data: { deleteIssue: null }, errors: [{ type: 'FORBIDDEN' }] });
      for (const x of github.issues.values()) if (x.node_id === body.variables.id) github.issues.delete(x.number);
      return void reply(200, { data: { deleteIssue: {} } });
    }
    if (request.method === 'POST' && request.url === '/repos/ornek/manifesto/issues') {
      const slow = github.mode === 'slow';
      const cut = github.mode === 'cut';
      github.creating = true;
      if (slow) await new Promise((r) => setTimeout(r, 1200));
      const fresh: FakeIssue = { number: (last += 1), node_id: `node-${last}`, title: body.title, body: body.body, labels: body.labels, state: 'open' };
      github.issues.set(fresh.number, fresh);
      github.created.push(fresh.body);
      github.creating = false;
      return void (cut ? response.destroy() : reply(201, fresh));
    }
    if (request.method === 'GET' && request.url?.startsWith('/repos/ornek/manifesto/issues?')) return void reply(200, [...github.issues.values()].reverse());
    if (!issue) return void reply(404, {});
    if (request.method === 'PATCH') Object.assign(issue, { title: body.title, body: body.body, state: body.state });
    reply(200, issue);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  github.url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  return github;
}

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

async function runBackend(): Promise<void> {
  const content = path.join(TMP, 'backend-content');
  const data = path.join(TMP, 'backend-data');
  copyContent(content);
  const file = path.join(data, 'preview-trial.sqlite');
  const env = { CONTENT_DIR: content, DATA_DIR: data, TRUSTED_PROXY: 'on' };
  const target = 'principle:privacy';
  const list = async (query = '') => (await new Client().request(`/api/comment?target=${target}${query}`, { address: '198.51.100.250' })).data as Row;
  const report = (body: unknown, address: string, client = new Client()) => client.request('/api/comment/report', { method: 'POST', body, address });
  const { contentHash, id: draftId } = JSON.parse(fs.readFileSync(path.join(content, 'manifesto', 'meta.json'), 'utf8')) as { contentHash: string; id: string };

  section('B1. An existing database is upgraded in place');
  {
    fs.mkdirSync(data, { recursive: true });
    await sql(file, (d) =>
      d.exec(`
        CREATE TABLE participants (id TEXT PRIMARY KEY, recovery_hash TEXT NOT NULL UNIQUE, created TEXT NOT NULL);
        CREATE TABLE consents (participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE, purpose TEXT NOT NULL CHECK (purpose IN ('signature', 'reaction', 'suggestion')),
          text_version TEXT NOT NULL, notice_version TEXT NOT NULL, granted TEXT NOT NULL, PRIMARY KEY (participant_id, purpose, text_version));
        CREATE TABLE comments (id TEXT PRIMARY KEY, participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE, target TEXT NOT NULL, text TEXT NOT NULL, content_hash TEXT NOT NULL,
          notice_version TEXT NOT NULL, created TEXT NOT NULL, locale TEXT NOT NULL DEFAULT 'tr', UNIQUE (participant_id, target, content_hash));
        INSERT INTO participants VALUES ('old-person', 'old-hash', '${daysAgo(5)}');
        INSERT INTO consents VALUES ('old-person', 'signature', 'v1', 'n1', '${daysAgo(5)}');
        INSERT INTO comments VALUES ('old-comment', 'old-person', '${target}', 'Comment from the old database.', 'h', 'n1', '${daysAgo(5)}', 'tr');
      `),
    );
    await startServer(env);
    const old = await list();
    check('a comment from the old database is still served', old.count === 1 && old.comments[0]?.id === 'old-comment');
    let columns: string[] = [];
    let consents = 0;
    await sql(file, (d) => {
      columns = (d.prepare('PRAGMA table_info(comments)').all() as Row[]).map((c) => c.name);
      consents = (d.prepare('SELECT COUNT(*) AS n FROM consents').get() as Row).n;
    });
    check('the new columns exist and no row was lost', ['hidden_at', 'hidden_reason', 'hidden_note'].every((c) => columns.includes(c)) && consents === 1);
  }

  section('B2. Health, headers and policies');
  {
    const visitor = new Client();
    const health = await visitor.request('/api/health');
    check('the health endpoint answers without details', health.status === 200 && health.text === '{"ok":true}' && !visitor.cookie);
    const home = await visitor.request('/');
    const policy = home.extraHeaders.get('content-security-policy') ?? '';
    const nonce = /'nonce-([^']+)'/.exec(policy)?.[1] ?? '';
    const scripts = home.text.match(/<script\b[^>]*>/g) ?? [];
    check('the script policy uses a nonce and no unsafe-inline', nonce.length >= 16 && !/script-src[^;]*unsafe/.test(policy));
    check('every script tag of a page carries the nonce', scripts.length > 0 && scripts.every((tag) => tag.includes(`nonce="${nonce}"`)), scripts.find((tag) => !tag.includes(nonce)));
    const second = (await visitor.request('/')).extraHeaders.get('content-security-policy');
    check('the nonce changes with every response', second !== policy);
    check('no HSTS header in preview', !home.extraHeaders.get('strict-transport-security'));
    check('API responses allow nothing to be loaded', (health.extraHeaders.get('content-security-policy') ?? '').includes("default-src 'none'"));
    const redirect = await visitor.request('/tr/%5Cevil.example');
    const location = redirect.extraHeaders.get('location') ?? '';
    check('the locale redirect never leaves the site', new URL(location || '/', BASE).host === new URL(BASE).host, location);
    check('without search indexing there is no sitemap', (await visitor.request('/sitemap.xml')).status === 404);
    check('without a contact there is no security.txt', (await visitor.request('/.well-known/security.txt')).status === 404);
    check('the image optimizer is not a public endpoint', (await visitor.request('/_next/image?url=%2Fopengraph-image&w=640&q=75')).status === 404);
  }

  section('B3. Comments: date only, session renewal, consent withdrawal');
  const author = new Client();
  let first: Row = {};
  {
    const post = await author.request('/api/comment', { method: 'POST', body: { target, text: 'ASP.NET ekibinden ilk yorum.', consent: CONSENT.comment } });
    first = post.data?.comment ?? {};
    check('a comment is accepted, a product name is not taken for a link', post.status === 201 && post.data.hidden === false);
    check('the public reply carries a date without a time', /^\d{4}-\d{2}-\d{2}$/.test(first.created));
    const second = await author.request('/api/comment', { method: 'POST', body: { target, text: 'İkinci\u202E yorum.\n\n\n\n\nSon.' } });
    check('direction overrides and runs of empty lines are removed', second.data.comment?.text === 'İkinci yorum.\n\nSon.');
    const publicList = await list();
    check('comments of the same day keep their order', publicList.comments[0].id === second.data.comment.id && publicList.comments[1].id === first.id && publicList.comments.every((c: Row) => c.created.length === 10));

    check('a session used today is not renewed', (await author.request('/api/status')).extraHeaders.getSetCookie().length === 0);
    await sql(file, (d) => d.prepare('UPDATE sessions SET last_seen = ?').run(daysAgo(2)));
    const token = author.cookie;
    const renewed = (await author.request('/api/status')).extraHeaders.getSetCookie();
    check('the first use on a later day renews the same cookie', renewed.length === 1 && renewed[0].startsWith(`${token};`) && /Max-Age=15552000/.test(renewed[0]));
    check('and only once that day', (await author.request('/api/status')).extraHeaders.getSetCookie().length === 0);

    const other = await author.request('/api/comment', { method: 'DELETE', body: { id: second.data.comment.id } });
    check('consent stays while a comment is left', other.data.consentWithdrawn === null && other.data.identityDeleted === false);
    const reaction = await author.request('/api/reaction', { method: 'POST', body: { target: `draft:${draftId}`, active: true, consent: CONSENT.reaction } });
    const undo = await author.request('/api/reaction', { method: 'POST', body: { target: `draft:${draftId}`, active: false } });
    const consents = (await author.request('/api/status')).data.consents.map((c: Row) => c.purpose);
    check('undoing the last reaction withdraws that consent only', reaction.status === 200 && undo.data.consentWithdrawn === 'reaction' && consents.join() === 'comment');

    const text = (n: number) => ({ kind: 'feedback', version: draftId, text: `Görüş metni ${n}, yeterince uzun.`, idempotencyKey: `backend-test-key-${n}`, consent: CONSENT.suggestion });
    const s1 = await author.request('/api/suggestion', { method: 'POST', body: text(1) });
    const s2 = await author.request('/api/suggestion', { method: 'POST', body: text(2) });
    const clash = await author.request(`/api/suggestion/${s2.data.suggestion.id}`, { method: 'PATCH', body: { text: text(1).text } });
    check('correcting a suggestion into a copy of another one is refused (409, not 500)', clash.status === 409 && clash.data.code === 'duplicate');
    const w1 = await author.request(`/api/suggestion/${s1.data.suggestion.id}`, { method: 'DELETE' });
    const w2 = await author.request(`/api/suggestion/${s2.data.suggestion.id}`, { method: 'DELETE' });
    check('withdrawing the last suggestion withdraws its consent', w1.data.consentWithdrawn === null && w2.data.consentWithdrawn === 'suggestion' && w2.data.identityDeleted === false);
  }

  section('B4. Reporting a comment');
  {
    const visitor = new Client();
    const sent = await report({ id: first.id, reason: 'personal-data', note: 'Telefon numarası var: https://example.org/kanıt' }, '203.0.113.1', visitor);
    check('a visitor without a record can report; no cookie is set', sent.status === 200 && sent.data.reported === true && !visitor.cookie && !sent.extraHeaders.getSetCookie().length);
    const unknown = await report({ id: 'no-such-comment', reason: 'spam' }, '203.0.113.1');
    check('an unknown comment gets the same reply', unknown.status === 200 && unknown.text === sent.text);
    await report({ id: first.id, reason: 'personal-data' }, '203.0.113.1');
    await report({ id: first.id, reason: 'personal-data', note: 'İkinci kişinin notu.' }, '203.0.113.2');
    await report({ id: first.id, reason: 'spam' }, '203.0.113.2');
    let rows: Row[] = [];
    let stored = '';
    await sql(file, (d) => {
      rows = d.prepare('SELECT * FROM comment_reports ORDER BY reason').all() as Row[];
      stored = JSON.stringify(rows);
    });
    check('one record per comment and reason, counting separate visitors once', rows.length === 2 && rows[0].reason === 'personal-data' && rows[0].count === 2 && rows[1].count === 1 && JSON.parse(rows[0].notes).length === 2);
    check('neither the address nor any identity is stored', !stored.includes('203.0.113') && Object.keys(rows[0]).sort().join() === 'comment_id,count,created,decided,decision,id,notes,reason,updated');
    const noNote = await report({ id: first.id, reason: 'illegal' }, '203.0.113.3');
    const emptyNote = await report({ id: first.id, reason: 'other', note: '   ' }, '203.0.113.3');
    check('"illegal" and "other" need an explanation (422)', noNote.status === 422 && noNote.data.code === 'missing-field' && noNote.data.field === 'note' && emptyNote.status === 422);
    const longNote = await report({ id: first.id, reason: 'other', note: 'x'.repeat(501) }, '203.0.113.3');
    check('a note over 500 characters is refused (422)', longNote.status === 422 && longNote.data.code === 'too-long');
    const wrong = await report({ id: first.id, reason: 'because' }, '203.0.113.3');
    const foreign = await visitor.request('/api/comment/report', { method: 'POST', origin: 'https://baska-site.example', body: { id: first.id, reason: 'spam' } });
    check('an unknown reason (400) and another origin (403) are refused', wrong.status === 400 && foreign.status === 403);
    const statuses: number[] = [];
    for (let i = 0; i < 12; i += 1) statuses.push((await report({ id: first.id, reason: 'spam' }, `2001:db8:1:1::${i + 1}`)).status);
    check('reports are limited per network, for IPv6 per /64', statuses.slice(0, 10).every((x) => x === 200) && statuses[11] === 429, statuses.join());
    const forged = await report({ id: first.id, reason: 'spam' }, '9.9.9.9, 2001:db8:1:1::99');
    check('a forged first X-Forwarded-For entry does not evade the limit', forged.status === 429);
  }

  section('B5. Editor: reports, hiding, unhiding');
  {
    const reports = editor(['report', 'list'], env);
    check('the editor sees the open reports with comment and notes', reports.code === 0 && reports.output.includes(first.id) && reports.output.includes('personal-data ×2') && reports.output.includes('İkinci kişinin notu.'), reports.output);
    const dismiss = editor(['report', 'dismiss', first.id], env);
    check('dismissing closes the reports and keeps the comment', dismiss.code === 0 && /2 report\(s\) closed/.test(dismiss.output) && (await list()).comments.some((c: Row) => c.id === first.id));
    await report({ id: first.id, reason: 'harassment' }, '203.0.113.9');
    check('a later report is open again and says that the comment was kept before', editor(['report', 'list'], env).output.includes('kept before on'));
    const countBefore = (await list()).count;
    check('hiding needs a valid reason', editor(['comment', 'hide', first.id], env).code !== 0 && editor(['comment', 'hide', first.id, '--reason', 'dislike'], env).code !== 0);
    const hide = editor(['comment', 'hide', first.id, '--reason', 'harassment', '--note', 'Bir kişiyi hedef alıyor.'], env);
    const after = await list('&all=1');
    check('a hidden comment leaves the public list and the count', hide.code === 0 && after.count === countBefore - 1 && !after.comments.some((c: Row) => c.id === first.id), hide.output);
    check('it is gone from the page as well', !(await new Client().request('/ilkeler/mahremiyet')).text.includes('ASP.NET ekibinden'));
    const own = (await author.request('/api/participation')).data.records.comments.find((c: Row) => c.id === first.id);
    check('its author sees the reason and the note', !!own?.hiddenAt && own.hiddenReason === 'harassment' && own.hiddenNote === 'Bir kişiyi hedef alıyor.');
    const repost = await author.request('/api/comment', { method: 'POST', body: { target, text: 'ASP.NET ekibinden ilk yorum.' } });
    check('posting the same text again does not publish it', repost.status === 200 && repost.data.hidden === true && repost.data.isNew === false && repost.data.count === after.count);
    check('hiding closes the open reports', editor(['report', 'list'], env).output.includes('no open reports'));
    const unhide = editor(['comment', 'unhide', first.id], env);
    check('unhiding publishes it again', unhide.code === 0 && (await list()).count === countBefore);
    editor(['comment', 'hide', first.id, '--reason', 'illegal'], env);
  }

  section('B6. Purge, backup and restore');
  {
    const backups = path.join(TMP, 'backend-backups');
    fs.mkdirSync(backups);
    for (const name of ['manifesto-2020-01-01T000000Z.sqlite', 'manifesto-2020-01-02T000000Z.sqlite.age', 'keep-me.txt']) fs.writeFileSync(path.join(backups, name), '');
    editor(['comment', 'unhide', first.id], env);
    const backup = editor(['backup', backups], env);
    const files = fs.readdirSync(backups).filter((n) => n !== 'keep-me.txt');
    check('a backup is written while the server runs; expired copies are deleted, other files stay', backup.code === 0 && files.length === 1 && fs.existsSync(path.join(backups, 'keep-me.txt')), `${backup.output} ${files}`);
    editor(['comment', 'hide', first.id, '--reason', 'illegal'], env);
    await stopServer();
    for (const name of fs.readdirSync(data).filter((x) => x.startsWith('preview-trial.sqlite'))) fs.rmSync(path.join(data, name));
    fs.copyFileSync(path.join(backups, files[0]), file);
    const restored = editor(['after-restore'], env);
    let hidden: Row = {};
    await sql(file, (d) => (hidden = d.prepare('SELECT hidden_at, hidden_reason FROM comments WHERE id = ?').get(first.id) as Row));
    check('a comment hidden after the backup is hidden again after a restore', restored.code === 0 && !!hidden.hidden_at && hidden.hidden_reason === 'illegal', restored.output);

    await sql(file, (d) => {
      d.prepare('UPDATE comments SET hidden_at = ? WHERE id = ?').run(daysAgo(61), first.id);
      d.prepare("INSERT INTO comment_reports (comment_id, reason, created, updated) VALUES (?, 'spam', ?, ?)").run('old-comment', daysAgo(1), daysAgo(1));
      d.prepare("INSERT INTO comment_reports (comment_id, reason, created, updated, decision, decided) VALUES ('gone', 'spam', ?, ?, 'hidden', ?)").run(daysAgo(200), daysAgo(200), daysAgo(181));
      d.prepare("INSERT INTO comment_reports (comment_id, reason, created, updated, decision, decided) VALUES ('gone', 'other', ?, ?, 'hidden', ?)").run(daysAgo(200), daysAgo(200), daysAgo(179));
    });
    const purge = editor(['purge'], env);
    let left: Row = {};
    await sql(file, (d) => {
      left = d
        .prepare(
          `SELECT (SELECT COUNT(*) FROM comments WHERE id = ?) AS comment, (SELECT COUNT(*) FROM comment_reports WHERE comment_id = 'gone') AS decided,
                  (SELECT COUNT(*) FROM comment_reports WHERE decision IS NULL) AS open, (SELECT COUNT(*) FROM consents WHERE purpose = 'comment') AS consents`,
        )
        .get(first.id) as Row;
    });
    check('the purge deletes comments hidden for 60 days and decisions older than 180 days', purge.code === 0 && left.comment === 0 && left.decided === 1, `${purge.output} ${JSON.stringify(left)}`);
    check('the purge deletes consents without a record', left.consents === 0, purge.output);
    await sql(file, (d) => {
      d.exec("DELETE FROM participants WHERE id = 'old-person'");
      left = d.prepare('SELECT COUNT(*) AS n FROM comment_reports WHERE decision IS NULL').get() as Row;
    });
    check('open reports go with the comment when its author erases everything', left.n === 0);
    check('the emptied write-ahead log holds no deleted text', !fs.existsSync(`${file}-wal`) || !fs.readFileSync(`${file}-wal`).includes('ASP.NET ekibinden'));
  }

  section('B7. Live mode: switches, HTTPS, launch check');
  {
    const config = path.join(TMP, 'backend-config');
    const liveData = path.join(TMP, 'backend-live');
    fs.mkdirSync(config);
    const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'data-processing.preview.json'), 'utf8')) as Row;
    const write = (change: Row) => fs.writeFileSync(path.join(config, 'data-processing.json'), JSON.stringify({ ...sample, noticeVersion: 'test-1', synthetic: false, approval: { controllerApproved: true, approvedBy: 'Acceptance test', date: '2026-12-30' }, ...change }));
    const live = { ...env, SITE_MODE: 'live', CONFIG_DIR: config, DATA_DIR: liveData, PUBLIC_SITE_URL: 'https://manifesto.ornek-yayin.org', SEARCH_INDEXING: 'on', SECURITY_CONTACT: 'mailto:security@ornek-yayin.org', PUBLIC_REPOSITORY_URL: 'https://github.com/ornek/manifesto' };
    const { comment: commentPurpose, ...otherPurposes } = sample.purposes;
    // Comments not mentioned at all: the configuration still counts as complete and comments stay closed.
    write({ purposes: otherPurposes });
    await startServer(live);
    const person = new Client();
    const reaction = await person.request('/api/reaction', { method: 'POST', body: { target: `draft:${draftId}`, active: true, consent: CONSENT.reaction } });
    const closed = await person.request('/api/comment', { method: 'POST', body: { target, text: 'Canlıda kapalı yorum.', consent: CONSENT.comment } });
    check('live: comments are closed unless switched on, other purposes work', reaction.status === 200 && closed.status === 503 && closed.data.code === 'collection-closed');
    check('live: the cookie is Secure with the __Host- prefix', /^__Host-slm_session=/.test(person.lastSetCookie) && /; Secure/.test(person.lastSetCookie));
    const home = await person.request('/');
    check('live: HSTS is sent', /max-age=\d{7,}/.test(home.extraHeaders.get('strict-transport-security') ?? ''));
    const pages = ['/', '/en', '/gizlilik', '/katilim', '/ilkeler/mahremiyet', '/surumler'];
    const pageStatuses = await Promise.all(pages.map(async (page) => (await new Client().request(page)).status));
    check('live: every page renders while a purpose is missing from the configuration', pageStatuses.every((x) => x === 200), pageStatuses.join());

    const links = [...home.text.matchAll(/<a class="repository-link"[^>]*>/g)].map((m) => m[0]);
    check('the hero and the footer link to the repository in a new tab', links.length === 2 && links.every((a) => a.includes('href="https://github.com/ornek/manifesto"') && a.includes('target="_blank"') && a.includes('noopener')), links.join());
    const suggest = await person.request('/ilkeler/mahremiyet');
    check('a principle page offers the public suggestion form with the principle filled in', suggest.text.includes('href="https://github.com/ornek/manifesto/issues/new?template=suggestion.yml&amp;title=11.+Mahremiyet%3A+&amp;principle=11.+Mahremiyet"'));
    check('the GitHub mark is really drawn', /class="github-mark"[^>]*><path[^>]* d="M8 0/.test(suggest.text) && !/ d=""/.test(suggest.text));
    const both = await person.request('/katilim');
    check('the private suggestion form names the public way next to it', both.text.includes('issues/new?template=suggestion.yml') && both.text.includes('<textarea'));
    const contactPage = await person.request('/iletisim');
    check('the contact page links to the public discussions of the repository', contactPage.text.includes('href="https://github.com/ornek/manifesto/discussions"'));

    const sitemap = await person.request('/sitemap.xml');
    const robots = await person.request('/robots.txt');
    check('the sitemap lists every principle in every locale with alternates', sitemap.status === 200 && SLUGS.every((slug) => sitemap.text.includes(`<loc>https://manifesto.ornek-yayin.org/en/principles/${slug}</loc>`)) && sitemap.text.includes('hreflang="x-default"') && !sitemap.text.includes('katilim'));
    const urls = [...sitemap.text.matchAll(/<loc>https:\/\/manifesto\.ornek-yayin\.org([^<]*)<\/loc>/g)].map((m) => m[1] || '/');
    const broken: string[] = [];
    for (const address of urls.filter((u) => !u.includes('/principles/') || u.startsWith('/en/'))) {
      const page = await person.request(address);
      if (page.status !== 200 || /<meta name="robots" content="noindex/.test(page.text)) broken.push(address);
    }
    check('every listed address opens and may be indexed', urls.length > 0 && !broken.length, broken.join());
    check('robots.txt points to the sitemap', robots.text.includes('Sitemap: https://manifesto.ornek-yayin.org/sitemap.xml'));
    const securityTxt = await person.request('/.well-known/security.txt');
    check('security.txt carries contact and expiry', securityTxt.status === 200 && securityTxt.text.includes('Contact: mailto:security@ornek-yayin.org') && /Expires: \d{4}-/.test(securityTxt.text));

    write({ purposes: { ...otherPurposes, comment: { ...commentPurpose, enabled: true } } });
    const opened = await person.request('/api/comment', { method: 'POST', body: { target, text: 'Canlıda açık yorum.', consent: CONSENT.comment } });
    check('live: "enabled": true opens comments', opened.status === 201);

    const early = editor(['launch', 'check'], live);
    check('the launch check blocks and names what is missing', early.code === 1 && /FAIL\s+Version open/.test(early.output) && /FAIL\s+Notice and consent texts \(en\)/.test(early.output) && /PASS\s+Reverse proxy/.test(early.output), early.output);
    for (const locale of ['en', 'es', 'fr', 'nl', 'de']) fs.copyFileSync(path.join(ROOT, 'config', `data-processing.preview.${locale}.json`), path.join(config, `data-processing.${locale}.json`));
    const open = editor(['version', 'open', '1.0', '--summary', 'İlk sürüm imzaya açıldı.', '--reviewed'], live);
    const ready = editor(['launch', 'check'], live);
    check('the launch check passes once everything is in place', open.code === 0 && ready.code === 0 && ready.output.includes('Ready to launch'), ready.output);
    const signature = await person.request('/api/signature', { method: 'POST', body: { version: '1.0', digest: contentHash, consent: CONSENT.signature } });
    check('the opened version can be signed', signature.status === 200);
    await sql(path.join(liveData, 'manifesto.sqlite'), (d) => d.exec("UPDATE comments SET notice_version = 'preview-demo'"));
    check('demo comments in the live database block the launch', /FAIL\s+No trial data/.test(editor(['launch', 'check'], live).output));

    write({ approval: { controllerApproved: false, approvedBy: '', date: '' } });
    check('without approval new records are refused but withdrawal works', (await person.request('/api/reaction', { method: 'POST', body: { target: `draft:${draftId}`, active: true } })).status === 503 && (await person.request('/api/signature', { method: 'DELETE', body: { version: '1.0' } })).data.consentWithdrawn === 'signature');
    check('the retention purge keeps running while participation is closed', editor(['purge'], live).code === 0);
    check('reporting keeps working while participation is closed', (await report({ id: opened.data.comment.id, reason: 'spam' }, '203.0.113.77')).status === 200);
    await stopServer();
  }

  section('B8. Suggestions as GitHub issues');
  {
    const github = await fakeGitHub();
    const config = path.join(TMP, 'backend-github-config');
    const liveData = path.join(TMP, 'backend-github');
    fs.mkdirSync(config);
    const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'data-processing.preview.json'), 'utf8')) as Row;
    const write = (suggestion: Row) => fs.writeFileSync(path.join(config, 'data-processing.json'), JSON.stringify({ ...sample, noticeVersion: 'test-1', synthetic: false, approval: { controllerApproved: true, approvedBy: 'Acceptance test', date: '2026-12-30' }, purposes: { ...sample.purposes, suggestion: { ...sample.purposes.suggestion, ...suggestion } } }));
    const publicTexts = { publishToGitHub: true, consentText: 'Önerimin GitHub’da yayımlanmasına açık rıza veriyorum.', consentTextVersion: 'suggestion-consent-public' };
    const live = { ...env, SITE_MODE: 'live', CONFIG_DIR: config, DATA_DIR: liveData, PUBLIC_SITE_URL: 'https://manifesto.ornek-yayin.org', PUBLIC_REPOSITORY_URL: 'https://github.com/ornek/manifesto', GITHUB_API_URL: github.url, GITHUB_SYNC_SECONDS: '1' };
    const database = path.join(liveData, 'manifesto.sqlite');
    const until = async (condition: () => unknown) => {
      for (let i = 0; i < 60 && !condition(); i += 1) await new Promise((r) => setTimeout(r, 150));
      return !!condition();
    };
    let n = 0;
    const send = (client: Client, text: string, more: Row = {}) => client.request('/api/suggestion', { method: 'POST', body: { kind: 'feedback', version: draftId, text, idempotencyKey: `github-test-key-${(n += 1)}`, consent: { textVersion: publicTexts.consentTextVersion }, ...more } });
    const issueWith = (text: string) => [...github.issues.values()].find((x) => x.body.includes(text));

    write({});
    await startServer(live);
    const earlier = new Client();
    const privateOne = await send(earlier, 'Yalnız editör için yazılmış görüş.', { consent: CONSENT.suggestion });
    check('while the switch is off a suggestion stays private', privateOne.status === 201 && privateOne.data.suggestion.published === 0 && !github.issues.size && !plainText((await earlier.request('/katilim')).text).includes('herkese açık yayımlanır'));
    write({ publishToGitHub: true });
    check('publishing without a consent text that names GitHub closes collection', (await send(new Client(), 'Rıza metni eksikken gönderim.')).status === 503);
    write(publicTexts);
    check('the launch check asks for the key of the app', /FAIL\s+Suggestions on GitHub/.test(editor(['launch', 'check'], live).output));
    fs.writeFileSync(path.join(config, 'github-app.json'), JSON.stringify(github.credentials));
    check('and accepts it', /PASS\s+Suggestions on GitHub/.test(editor(['launch', 'check'], live).output));

    const page = await earlier.request('/katilim');
    check('the form says that the text becomes public and offers no second way', plainText(page.text).includes('Yazdığın herkese açık yayımlanır') && !page.text.includes('issues/new?template'));
    check('the privacy page no longer says that only the editor reads suggestions', !plainText((await earlier.request('/gizlilik')).text).includes('yalnızca editör okur'));
    check('the old consent does not cover publication', (await send(earlier, 'Eski rızayla yeni gönderim denemesi.', { consent: undefined })).status === 422);

    const person = new Client();
    const hostile = 'Selam @cagri ve ornek/manifesto#1, https://spam.example <img src=x> ![a](b) **kalın**\n\n    # başlık';
    const sent = await send(person, hostile, { kind: 'improve-principle', principle: 'privacy', rationale: 'Gerekçe metni burada duruyor.' });
    const issue = issueWith('Gerekçe metni burada duruyor');
    check('sending opens an issue and returns its address', sent.status === 201 && sent.data.suggestion.issueUrl === `https://github.com/ornek/manifesto/issues/${issue?.number}` && github.issues.size === 1, JSON.stringify(sent.data));
    check('the issue names the principle and carries the labels', !!issue?.title.startsWith('11. Mahremiyet: ') && issue.labels.join() === 'suggestion,from-site', issue?.title);
    // GitHub shows a title as plain text, so there only mentions, references and links matter.
    const active = /@cagri|#1\b|https:\/\/spam/;
    check('the text cannot mention, link, embed or format anything', !!issue && !active.test(issue.title) && !active.test(issue.body) && !/(?<!\\)<img|!\[a|\*\*kalın/.test(issue.body) && issue.body.includes('kalın'), issue?.body);
    const stored: Row = {};
    await sql(database, (d) => Object.assign(stored, d.prepare('SELECT id, participant_id, github_ref FROM suggestions WHERE github_issue IS NOT NULL').get()));
    check('nothing that points to the participant is in the issue', !!issue && !issue.body.includes(stored.id) && !issue.body.includes(stored.participant_id) && stored.github_ref !== stored.id);
    check('the private suggestion was not published', !issueWith('Yalnız editör için'));
    const change = await person.request(`/api/suggestion/${sent.data.suggestion.id}`, { method: 'PATCH', body: { text: 'Yayımdan sonra değiştirme denemesi.', rationale: 'Gerekçe olarak bu yeterli.' } });
    check('a published suggestion cannot be edited in place', change.status === 409 && change.data.code === 'publishedNotEditable');
    await person.request(`/api/suggestion/${sent.data.suggestion.id}`, { method: 'DELETE' });
    check('withdrawing deletes the issue', await until(() => github.issues.size === 0));

    github.mode = 'down';
    const waiting = await send(person, 'GitHub kapalıyken yazılan görüş.');
    check('while GitHub is down the suggestion is kept and marked as waiting', waiting.status === 201 && waiting.data.suggestion.published === 1 && waiting.data.suggestion.issueUrl === null);
    github.mode = 'ok';
    check('it is published once GitHub is back', await until(() => issueWith('GitHub kapalıyken')));

    github.mode = 'cut';
    await send(person, 'Yanıtı yolda kaybolan görüş.');
    github.mode = 'ok';
    let linked = false;
    for (let i = 0; i < 40 && !linked; i += 1) {
      await new Promise((r) => setTimeout(r, 150));
      linked = !!(await person.request('/api/participation')).data.records.suggestions.find((x: Row) => x.text.startsWith('Yanıtı yolda'))?.issueUrl;
    }
    check('an issue whose reply was lost is found again, not opened twice', linked && [...github.issues.values()].filter((x) => x.body.includes('Yanıtı yolda')).length === 1);

    github.mode = 'slow';
    const race = send(person, 'Yayımlanırken geri çekilen görüş.');
    let raceId = '';
    await until(() => github.creating);
    await sql(database, (d) => (raceId = (d.prepare("SELECT id FROM suggestions WHERE text LIKE 'Yayımlanırken%'").get() as Row).id));
    await person.request(`/api/suggestion/${raceId}`, { method: 'DELETE' });
    github.mode = 'ok';
    await race;
    check('a suggestion withdrawn while it is being published leaves no issue', (await until(() => github.created.some((x) => x.includes('Yayımlanırken')))) && (await until(() => !issueWith('Yayımlanırken'))));

    github.mode = 'no-delete';
    await person.request('/api/participation', { method: 'DELETE', body: {} });
    check('where the app may not delete, the text is taken out and the issue closed', await until(() => github.issues.size === 2 && [...github.issues.values()].every((x) => x.body === '' && x.state === 'closed')));
    github.issues.clear();
    let left = 1;
    for (let i = 0; i < 40 && left; i += 1) {
      await new Promise((r) => setTimeout(r, 150));
      await sql(database, (d) => (left = (d.prepare('SELECT COUNT(*) AS n FROM github_removals').get() as Row).n));
    }
    check('the reminder disappears once the owner has deleted the issues', left === 0);
    check('every request was signed with the key of the app and asked for issues only', github.valid);
    await stopServer();
    github.close();
  }

  section('B9. Broken surroundings');
  {
    const broken = path.join(TMP, 'backend-broken');
    fs.mkdirSync(broken);
    await startServer({ ...env, CONTENT_DIR: broken });
    const health = await new Client().request('/api/health');
    check('the health endpoint reports broken content without details (503)', health.status === 503 && health.text === '{"ok":false}');
    await stopServer();
  }
}

async function main(): Promise<void> {
  if (!fs.existsSync(path.join(ROOT, DIST, 'BUILD_ID')) || (STANDALONE && !fs.existsSync(path.join(ROOT, DIST, 'standalone', 'server.js')))) {
    console.error(STANDALONE ? 'Build first with NEXT_OUTPUT=standalone' : 'Build first: npm run build');
    process.exit(2);
  }
  console.log(`Temporary directory: ${TMP}`);
  const part = process.argv[2];
  if (part !== 'backend') {
    copyContent(CONTENT);
    await run();
  }
  if (part !== 'site') await runBackend();
}

main()
  .catch((error) => {
    failures.push(`Unexpected error: ${error instanceof Error ? error.message : String(error)}`);
    console.error(error);
  })
  .finally(async () => {
    await stopServer();
    try {
      fs.rmSync(TMP, { recursive: true, force: true });
    } catch {
      /* a Windows file lock: the temporary directory can be deleted later */
    }
    console.log(`\n${passed} checks passed, ${failures.length} failed.`);
    if (failures.length) {
      console.log(failures.map((b) => `  ✗ ${b}`).join('\n'));
      process.exit(1);
    }
  });

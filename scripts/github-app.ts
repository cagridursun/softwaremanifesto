/**
 * Registers the GitHub App that opens suggestions as issues (docs/launch-runbook.md). It runs on the owner's
 * machine only: the owner confirms two pages on GitHub, and the key arrives here without being copied by hand.
 * The app may read and write issues in the one repository it is installed in, and nothing else.
 *
 * Usage: npx tsx scripts/github-app.ts https://github.com/<owner>/<name> [https://<site>]
 */
import { createSign, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const [repository = '', site = repository] = process.argv.slice(2);
const match = /^https:\/\/github\.com\/([\w-]+)\/([\w.-]+)$/.exec(repository);
if (!match || !/^https:\/\/[^\s"'<>]+$/.test(site)) {
  console.error('Usage: npx tsx scripts/github-app.ts https://github.com/<owner>/<name> [https://<site>]');
  process.exit(1);
}
const [, owner, name] = match;
const PORT = 3210;
const HOME = `http://localhost:${PORT}`;
const FILE = path.join(process.cwd(), 'config', 'github-app.json');
const state = randomBytes(16).toString('hex');
let app: { id: number; pem: string; slug: string } | null = null;

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const page = (body: string) =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>GitHub App</title><style>body{font:18px/1.6 system-ui;max-width:36rem;margin:4rem auto;padding:0 1rem}button{font:inherit;font-weight:600;padding:.7rem 1.2rem;cursor:pointer}</style>${body}</html>`;

const manifest = {
  name: `${name}`.slice(0, 34),
  url: site,
  description: `Opens the suggestions sent through ${site} as issues.`,
  hook_attributes: { url: site, active: false },
  redirect_url: `${HOME}/created`,
  setup_url: `${HOME}/installed`,
  public: false,
  default_permissions: { issues: 'write' },
  default_events: [],
};

async function api(method: string, address: string, token?: string): Promise<any> {
  const reply = await fetch(`https://api.github.com${address}`, {
    method,
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'manifesto-site', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  if (!reply.ok) throw new Error(`GitHub replied ${reply.status}`);
  return reply.json();
}

function appToken(id: number, key: string): string {
  const now = Math.floor(Date.now() / 1000);
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const content = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iat: now - 60, exp: now + 540, iss: String(id) })}`;
  return `${content}.${createSign('RSA-SHA256').update(content).sign(key, 'base64url')}`;
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', HOME);
  const reply = (status: number, body: string) => response.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(page(body));
  try {
    if (url.pathname === '/') {
      return void reply(
        200,
        `<h1>Suggestions as GitHub issues</h1><p>GitHub will ask you to create a small app. It can only read and write issues in <b>${escape(`${owner}/${name}`)}</b>. If the name is taken, choose another one there.</p>
<form method="post" action="https://github.com/settings/apps/new?state=${state}"><input type="hidden" name="manifest" value="${escape(JSON.stringify(manifest))}"><button>Continue on GitHub</button></form>`,
      );
    }
    if (url.pathname === '/created') {
      const code = url.searchParams.get('code') ?? '';
      if (url.searchParams.get('state') !== state || !/^[\w-]+$/.test(code)) return void reply(400, '<h1>This link is not valid</h1><p>Start again from the first page.</p>');
      app = await api('POST', `/app-manifests/${code}/conversions`);
      return void response.writeHead(302, { Location: `https://github.com/apps/${app!.slug}/installations/new` }).end();
    }
    if (url.pathname === '/installed') {
      if (!app) return void reply(400, '<h1>Start again from the first page</h1>');
      // Asked from GitHub instead of taken from the address, so the app is known to reach this very repository.
      const installation = await api('GET', `/repos/${owner}/${name}/installation`, appToken(app.id, app.pem));
      fs.writeFileSync(FILE, JSON.stringify({ appId: String(app.id), installationId: String(installation.id), privateKey: app.pem }, null, 2), { mode: 0o600 });
      reply(200, '<h1>Done</h1><p>The app is ready. You can close this page.</p>');
      console.log(`Saved to ${FILE}. Keep this file secret.`);
      server.close();
      server.closeAllConnections();
      return;
    }
    reply(404, '<h1>Not found</h1>');
  } catch (error) {
    reply(502, `<h1>That did not work</h1><p>${escape(error instanceof Error ? error.message : 'Unknown error')}. ${app ? `Install the app in ${escape(name)} and open <a href="/installed">this page</a> again.` : 'Start again from the first page.'}</p>`);
  }
});
server.listen(PORT, '127.0.0.1', () => console.log(`Open ${HOME} in the browser where you are signed in to GitHub.`));

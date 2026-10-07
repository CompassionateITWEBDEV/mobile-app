const assert = require('node:assert/strict');
const test = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const { createServer } = require('../server/serve');
const root = path.resolve(__dirname, '..');
let server;
let baseUrl;

test.before(async () => {
  assert.ok(readFileSync(path.join(root, 'web-build/index.html'), 'utf8'), 'Run the full production build first.');
  server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { if (server) await new Promise((resolve) => server.close(resolve)); });

test('browser root serves the real web export, not the QR landing page', async () => {
  const response = await fetch(`${baseUrl}/`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/html/);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const html = await response.text();
  assert.equal(html, readFileSync(path.join(root, 'web-build/index.html'), 'utf8'));
  assert.match(html, /_expo\/static\/js\/web/);
  assert.doesNotMatch(html, /EXPS_URL|qr-code|Open in Expo Go/);
});

test('exported browser entry and styles are reachable and include both sign-in roles', async () => {
  const html = await (await fetch(`${baseUrl}/`)).text();
  const references = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1]).filter((url) => url.startsWith('/'));
  let scripts = '';
  for (const reference of references) {
    const response = await fetch(`${baseUrl}${reference}`);
    assert.equal(response.status, 200, reference);
    if (reference.endsWith('.js')) {
      assert.match(response.headers.get('content-type'), /javascript/);
      scripts += await response.text();
    }
  }
  assert.match(scripts, /Sign in/);
  assert.ok(/\[['"]patient['"],\s*['"]staff['"]\]/.test(scripts), 'Both role choices must be present in the exported entry.');
  assert.ok(scripts.includes('toUpperCase()'), 'The role choices must retain their displayed labels.');
  assert.ok(scripts.includes('Use your MASE patient or staff account'), 'The sign-in screen must be included.');
});

test('web deep links and refreshes serve the SPA while missing assets return 404', async () => {
  for (const route of ['/sign-in', '/messages', '/field-visits']) {
    const response = await fetch(`${baseUrl}${route}`);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /_expo\/static\/js\/web/);
  }
  assert.equal((await fetch(`${baseUrl}/_expo/static/js/web/missing.js`)).status, 404);
});

test('mobile path still serves the Expo Go landing page to browsers', async () => {
  for (const route of ['/mase-mobile', '/mase-mobile/']) {
    const response = await fetch(`${baseUrl}${route}`);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /exps:\/\//);
    assert.doesNotMatch(html, /_expo\/static\/js\/web/);
  }
});

test('iOS and Android native manifests, launch bundles, and assets remain available', async () => {
  for (const platform of ['ios', 'android']) {
    for (const route of ['/mase-mobile/', '/mase-mobile/manifest', '/manifest']) {
      const response = await fetch(`${baseUrl}${route}`, { headers: { 'expo-platform': platform } });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('expo-protocol-version'), '1');
      const manifest = await response.json();
      const launchPath = new URL(manifest.launchAsset.url).pathname;
      assert.match(launchPath, /^\/mase-mobile\//);
      const bundle = await fetch(`${baseUrl}${launchPath}`);
      assert.equal(bundle.status, 200);
      assert.match(bundle.headers.get('content-type'), /javascript/);
      const firstAsset = manifest.assets?.[0];
      if (firstAsset) assert.equal((await fetch(`${baseUrl}${new URL(firstAsset.url).pathname}`)).status, 200);
    }
  }
});

test('mobile prefix does not capture similar web routes or expose server files', async () => {
  const response = await fetch(`${baseUrl}/mase-mobile-extra`);
  assert.match(await response.text(), /_expo\/static\/js\/web/);
  assert.equal((await fetch(`${baseUrl}/package.json`)).status, 404);
  assert.equal((await fetch(`${baseUrl}/server/serve.js`)).status, 404);
});

test('deployment owns the root and builds both browser and native exports', () => {
  const artifact = readFileSync(path.join(root, '.replit-artifact/artifact.toml'), 'utf8');
  assert.match(artifact, /paths\s*=\s*\[\s*"\/"\s*,\s*"\/mase-mobile\/"\s*\]/);
  const scripts = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).scripts;
  assert.match(scripts.build, /node scripts\/build\.js && pnpm run build:web/);
  assert.match(scripts['build:web'], /expo export --platform web --output-dir web-build/);
});

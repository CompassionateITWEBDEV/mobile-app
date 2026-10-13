import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const actor = {
  actorType: 'staff', id: 'test-staff', organizationId: 'test-org',
  email: null, firstName: 'Test staff', lastName: null, role: 'staff', fullName: null,
};
const auth = { accessToken: 'test-access', refreshToken: 'test-refresh', tokenType: 'Bearer', expiresIn: 900, actor };

function harness(platform = 'web', fetcher = () => { throw new Error('Unexpected network request'); }) {
  const secureValues = new Map();
  const secureCalls = [];
  const secureStore = Object.fromEntries(['getItemAsync', 'setItemAsync', 'deleteItemAsync'].map((method) => [
    method, async (key, value) => {
      secureCalls.push(method);
      if (platform === 'web') throw new Error('SecureStore is native-only');
      if (method === 'getItemAsync') return secureValues.get(key) ?? null;
      if (method === 'setItemAsync') secureValues.set(key, value);
      else secureValues.delete(key);
    },
  ]));
  function load(file, imports = {}) {
    const module = { exports: {} };
    const output = ts.transpileModule(readFileSync(resolve(root, file), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    vm.runInNewContext(`(function(require,module,exports){${output}\n})`, {
      fetch: fetcher, AbortController, setTimeout, clearTimeout,
      localStorage: new Proxy({}, { get() { throw new Error('Never store tokens in localStorage'); } }),
      sessionStorage: new Proxy({}, { get() { throw new Error('Never store tokens in sessionStorage'); } }),
    })((name) => {
      assert.ok(name in imports, `Unexpected dependency ${name}`);
      return imports[name];
    }, module, module.exports);
    return module.exports;
  }
  const session = load('services/session.ts', { 'react-native': { Platform: { OS: platform } }, 'expo-secure-store': secureStore });
  const apiModule = load('services/maseApi.ts', {
    '@/config/env': { config: { environment: 'production', isMockMode: false, apiBaseUrl: 'https://mase.test' } },
    '@/services/maseContract': load('services/maseContract.ts'),
    '@/services/appointmentContract': load('services/appointmentContract.ts'),
    '@/services/liveOperationsContract': load('services/liveOperationsContract.ts'),
    '@/services/accountDeletionContract': load('services/accountDeletionContract.ts'),
    '@/services/session': session,
  });
  return { ...session, api: apiModule.maseApi, secureCalls, secureValues };
}
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

test('web staff login retains tokens and actor; visits and refresh make bearer requests', async () => {
  const requests = [];
  const h = harness('web', async (url, init) => {
    requests.push({ url, init });
    return json(url.endsWith('/auth/login') ? auth : { visits: [] });
  });
  await h.api.login('staff', 'test@example.invalid', 'test-only');
  assert.equal(await h.sessionStore.getAccessToken(), auth.accessToken);
  assert.equal(await h.sessionStore.getRefreshToken(), auth.refreshToken);
  assert.equal((await h.sessionStore.getActorMetadata()).id, actor.id);
  await h.api.getFieldVisits();
  await h.api.getFieldVisits();
  assert.equal(requests.length, 3);
  assert.equal(requests[0].url, 'https://mase.test/api/v1/mobile/auth/login');
  for (const request of requests.slice(1)) {
    assert.equal(request.url, 'https://mase.test/api/v1/mobile/evv/visits');
    assert.equal(request.init.headers.Authorization, `Bearer ${auth.accessToken}`);
  }
  assert.equal(h.secureCalls.length, 0);
});

test('web token rotation keeps actor and refresh token when not replaced', async () => {
  const { sessionStore: store, subscribeToSession } = harness();
  const notifications = [];
  subscribeToSession((value) => notifications.push(value));
  await store.setTokens('first', 'refresh-first', actor);
  await store.setTokens('rotated', undefined);
  assert.equal(await store.getAccessToken(), 'rotated');
  assert.equal(await store.getRefreshToken(), 'refresh-first');
  assert.equal((await store.getActorMetadata()).id, actor.id);
  await store.setAccessToken('updated');
  assert.equal(await store.getAccessToken(), 'updated');
  assert.deepEqual(notifications, [true, true, true]);
});

test('web new login replaces actor and removes the previous refresh token', async () => {
  const { sessionStore: store } = harness();
  await store.setTokens('first', 'previous-refresh', actor);
  await store.setTokens('second', undefined, { ...actor, id: 'other-staff' });
  assert.equal(await store.getRefreshToken(), null);
  assert.equal((await store.getActorMetadata()).id, 'other-staff');
});

test('web signed-out requests fail closed before fetch; clearing removes all session data', async () => {
  const h = harness();
  await assert.rejects(h.api.getFieldVisits(), (error) => error.code === 'unauthenticated');
  await h.sessionStore.setTokens('access', 'refresh', actor);
  await h.sessionStore.clear();
  assert.equal(await h.sessionStore.getAccessToken(), null);
  assert.equal(await h.sessionStore.getRefreshToken(), null);
  assert.equal(await h.sessionStore.getActorMetadata(), null);
  await assert.rejects(h.api.getFieldVisits(), (error) => error.code === 'unauthenticated');
});

test('web page reload starts signed out, with no persistent credentials', async () => {
  const firstPage = harness();
  await firstPage.sessionStore.setTokens('access', 'refresh', actor);
  const reloadedPage = harness();
  assert.equal(await reloadedPage.sessionStore.getAccessToken(), null);
  assert.equal(await reloadedPage.sessionStore.getActorMetadata(), null);
});

test('web delayed invalidation cannot clear a newer token; matching invalidation clears actor and refresh', async () => {
  const { sessionStore: store, subscribeToSession } = harness();
  const notifications = [];
  subscribeToSession((value) => notifications.push(value));
  await store.setTokens('old', 'refresh', actor);
  await store.setAccessToken('new');
  assert.equal(await store.clearIfMatches('old'), false);
  assert.equal(await store.getAccessToken(), 'new');
  assert.equal(await store.clearIfMatches('new'), true);
  assert.equal(await store.getAccessToken(), null);
  assert.equal(await store.getRefreshToken(), null);
  assert.equal(await store.getActorMetadata(), null);
  assert.deepEqual(notifications, [true, true, false]);
});

test('web 401 refresh rotates bearer token and retries visits with actor intact', async () => {
  const requests = [];
  const h = harness('web', async (url, init) => {
    requests.push({ url, init });
    if (url.endsWith('/auth/refresh')) {
      assert.equal(JSON.parse(init.body).refreshToken, 'test-refresh');
      return json({ accessToken: 'rotated', tokenType: 'Bearer', expiresIn: 900 });
    }
    return init.headers.Authorization === 'Bearer rotated' ? json({ visits: [] }) : json({ error: 'Expired' }, 401);
  });
  await h.sessionStore.setTokens(auth.accessToken, auth.refreshToken, actor);
  await h.api.getFieldVisits();
  assert.equal(requests.length, 3);
  assert.equal(requests[2].init.headers.Authorization, 'Bearer rotated');
  assert.equal((await h.sessionStore.getActorMetadata()).id, actor.id);
});

test('web rejected refresh clears the session and notifies the signed-in UI', async () => {
  const h = harness('web', async () => json({ error: 'Unauthorized' }, 401));
  const notifications = [];
  h.subscribeToSession((value) => notifications.push(value));
  await h.sessionStore.setTokens(auth.accessToken, auth.refreshToken, actor);
  await assert.rejects(h.api.getFieldVisits(), (error) => error.status === 401);
  assert.equal(await h.sessionStore.getAccessToken(), null);
  assert.equal(await h.sessionStore.getActorMetadata(), null);
  assert.deepEqual(notifications, [true, false]);
});

test('web unauthorized session without a refresh token is cleared', async () => {
  const h = harness('web', async () => json({ error: 'Unauthorized' }, 401));
  await h.sessionStore.setTokens('access', undefined, actor);
  await assert.rejects(h.api.getFieldVisits(), (error) => error.status === 401);
  assert.equal(await h.sessionStore.getAccessToken(), null);
});

for (const platform of ['ios', 'android']) {
  test(`${platform} still uses SecureStore for tokens, actor, rotation and compare-and-clear`, async () => {
    const h = harness(platform);
    await h.sessionStore.setTokens('access', 'refresh', actor);
    assert.equal(await h.sessionStore.getAccessToken(), 'access');
    assert.equal(await h.sessionStore.getRefreshToken(), 'refresh');
    assert.equal((await h.sessionStore.getActorMetadata()).id, actor.id);
    await h.sessionStore.setAccessToken('rotated');
    assert.equal(await h.sessionStore.clearIfMatches('access'), false);
    assert.equal(await h.sessionStore.clearIfMatches('rotated'), true);
    assert.equal(h.secureValues.size, 0);
    await h.sessionStore.setTokens('another', 'another-refresh', actor);
    await h.sessionStore.clear();
    assert.equal(h.secureValues.size, 0);
    assert.ok(h.secureCalls.length > 0);
  });
}

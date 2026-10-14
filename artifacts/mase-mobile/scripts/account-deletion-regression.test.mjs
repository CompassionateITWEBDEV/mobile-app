import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import vm from 'node:vm';

const ts = createRequire(import.meta.url)('typescript');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
function load(file, imports = {}, globals = {}) {
  const module = { exports: {} };
  const output = ts.transpileModule(readFileSync(resolve(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(`(function(require,module,exports){${output}\n})`, globals)((name) => {
    assert.ok(name in imports, `Unexpected dependency ${name}`);
    return imports[name];
  }, module, module.exports);
  return module.exports;
}
const contract = load('services/accountDeletionContract.ts');
const actor = { actorType: 'patient', id: 'synthetic-patient', organizationId: 'synthetic-org',
  firstName: 'Synthetic', lastName: null, email: null, clientNumber: null };
const eligibility = { eligible: true, reason: 'self_signup', deletionRequestedAt: null, clinicalRecordsRetained: true };
const success = { ok: true, status: 'deletion_requested',
  loginDisabled: true, clinicalRecordsRetained: true };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function harness(overrides = {}) {
  let currentActor = actor;
  let currentToken = 'synthetic-token';
  const calls = [];
  const sessionStore = {
    getActorMetadata: async () => currentActor,
    getAccessToken: async () => currentToken,
    clearIfMatches: async () => { throw Error('Unexpected session clearing'); },
    ...overrides.session,
  };
  const apiModule = load('services/maseApi.ts', {
    '@/config/env': { config: { environment: 'production', isMockMode: false, apiBaseUrl: 'https://mase.test' } },
    '@/services/maseContract': load('services/maseContract.ts'),
    '@/services/appointmentContract': load('services/appointmentContract.ts'),
    '@/services/liveOperationsContract': load('services/liveOperationsContract.ts'),
    '@/services/accountDeletionContract': contract,
    '@/services/session': { sessionStore },
  }, {
    AbortController, URLSearchParams, setTimeout, clearTimeout,
    fetch: async (url, init) => {
      if (url.endsWith('/capabilities')) return json({ actorType: actor.actorType, organizationId: actor.organizationId,
        features: { accountDeletion: overrides.capability ?? true } });
      calls.push({ url, init });
      if (overrides.fetch) return overrides.fetch(url, init);
      return json(url.endsWith('/deletion-eligibility') ? eligibility : success);
    },
  });
  return { ...apiModule, calls, setActor: (next) => { currentActor = next; }, setToken: (next) => { currentToken = next; } };
}

test('only explicit own-account self_signup AND boolean permission enables deletion', () => {
  assert.equal(contract.parseAccountDeletionEligibility(eligibility, actor).eligible, true);
  for (const reason of ['not_self_signup', 'already_requested']) {
    assert.equal(contract.parseAccountDeletionEligibility({ ...eligibility, reason }, actor).eligible, false);
  }
  assert.equal(contract.parseAccountDeletionEligibility({ ...eligibility, eligible: false }, actor).eligible, false);
  for (const input of [{ ...eligibility, reason: undefined }, { ...eligibility, eligible: 'true' },
    { ...eligibility, patientId: 'other' }, { ...eligibility, organizationId: 'other' },
    { ...eligibility, reason: 'patient' }]) {
    assert.throws(() => contract.parseAccountDeletionEligibility(input, actor));
  }
  assert.throws(() => contract.parseAccountDeletionEligibility(eligibility, { ...actor, actorType: 'staff' }));
});
test('account responses allowlist only minimal nonclinical fields', () => {
  const result = contract.parseAccountDeletionEligibility({ ...eligibility, chart: 'NEVER_EXPOSE', pin: 'NEVER_EXPOSE' }, actor);
  assert.equal(JSON.stringify(result).includes('NEVER_EXPOSE'), false);
  assert.equal(JSON.stringify(contract.parseAccountDeletionResult({ ...success, chart: 'NEVER_EXPOSE' }, actor)).includes('NEVER_EXPOSE'), false);
});
test('deletion requires affirmative own-account disabled-login and retained-record confirmation', () => {
  assert.equal(contract.parseAccountDeletionResult(success, actor).status, 'deletion_requested');
  for (const input of [{ ...success, loginDisabled: false }, { ...success, loginDisabled: 'true' },
    { ...success, clinicalRecordsRetained: false }, { ...success, patientId: 'other' },
    { ...success, organizationId: 'other' }, { ...success, status: 'success' }, null]) {
    assert.throws(() => contract.parseAccountDeletionResult(input, actor));
  }
});
test('staff and signed-out sessions make no account requests', async () => {
  for (const a of [null, { ...actor, actorType: 'staff', role: 'admin' }]) {
    const h = harness();
    h.setActor(a);
    await assert.rejects(h.maseApi.getAccountDeletionEligibility());
    await assert.rejects(h.maseApi.requestAccountDeletion('DELETE'));
    assert.equal(h.calls.length, 0);
  }
});
test('confirmation must be exactly DELETE and cannot issue a request before confirmation', async () => {
  const h = harness();
  for (const value of ['', 'delete', ' Delete ', 'DELETE ', '1234']) await assert.rejects(h.maseApi.requestAccountDeletion(value));
  assert.equal(h.calls.length, 0);
});
test('confirmation rechecks eligibility then posts exactly {confirmation} through existing bearer client', async () => {
  const h = harness();
  assert.equal((await h.maseApi.requestAccountDeletion('DELETE')).loginDisabled, true);
  assert.equal(h.calls.length, 2);
  assert.equal(h.calls[0].url, 'https://mase.test/api/v1/mobile/account/deletion-eligibility');
  assert.equal(h.calls[0].init.method, 'GET');
  assert.equal(h.calls[1].url, 'https://mase.test/api/v1/mobile/account/delete');
  assert.equal(h.calls[1].init.method, 'POST');
   assert.deepEqual(JSON.parse(h.calls[1].init.body), { confirmation: 'DELETE_MY_ACCOUNT' });
  for (const call of h.calls) assert.equal(call.init.headers.Authorization, 'Bearer synthetic-token');
  assert.equal(h.calls.some((c) => /chart|intake|patient_id|clinical|pin/.test(c.url)), false);
});
test('ineligible, unavailable and malformed eligibility never issue a deletion POST', async () => {
  for (const response of [() => json({ ...eligibility, reason: 'not_self_signup', eligible: false }),
    () => json({ ...eligibility, eligible: false }), () => json({}), () => json({}, 404), () => json({}, 403)]) {
    const h = harness({ fetch: response });
    await assert.rejects(h.maseApi.requestAccountDeletion('DELETE'));
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0].init.method, 'GET');
  }
});
test('session identity changes during revalidation prevent deletion', async () => {
  const h = harness({ fetch: () => { h.setActor({ ...actor, id: 'new-patient' }); return json(eligibility); } });
  await assert.rejects(h.maseApi.requestAccountDeletion('DELETE'));
  assert.ok(h.calls.length <= 1);
});
test('token changes between eligibility and mutation prevent using a newer token', async () => {
  let tokenReads = 0;
  const h = harness({ session: { getAccessToken: async () => ++tokenReads >= 3 ? 'new-session-token' : 'synthetic-token' } });
  await assert.rejects(h.maseApi.requestAccountDeletion('DELETE'));
  assert.equal(h.calls.length, 0);
});
test('missing deletion endpoint, failures and invalid success are never fake successful deletion', async () => {
  for (const response of [() => json({}, 404), () => json({}, 403), () => json({}, 500),
    () => { throw Error('NEVER_EXPOSE'); }, () => json({ ...success, clinicalRecordsRetained: false })]) {
    const h = harness({ fetch: (url) => url.endsWith('/deletion-eligibility') ? json(eligibility) : response() });
    await assert.rejects(h.maseApi.requestAccountDeletion('DELETE'));
    assert.equal(h.calls.length, 2);
  }
});
test('deletion POST 401 is not automatically refreshed or replayed', async () => {
  const h = harness({ fetch: (url) => url.endsWith('/deletion-eligibility') ? json(eligibility) : json({}, 401) });
  await assert.rejects(h.maseApi.requestAccountDeletion('DELETE'));
  assert.equal(h.calls.length, 2);
  assert.equal(h.calls.some((c) => c.url.endsWith('/auth/refresh')), false);
});
test('mock account deletion fails explicitly without modifying mock clinical state', async () => {
  const h = harness();
  const preview = new h.MockMASEApi();
  await assert.rejects(preview.getAccountDeletionEligibility(), /live patient/);
  await assert.rejects(preview.requestAccountDeletion('DELETE'), /EMR endpoint/);
  assert.equal(h.calls.length, 0);
});
test('eligibility and action error display is safe and distinguishes unavailable from unauthorized', async () => {
  const h = harness();
  const messages = load('services/accountDeletion.ts', { './maseApi': {
    maseApi: { getAccountDeletionEligibility: async () => { throw new h.MASEApiError('NEVER_EXPOSE', 'http', 404); } },
    MASEApiError: h.MASEApiError,
  } });
  assert.equal((await messages.loadAccountDeletionEligibility()).status, 'not-available');
  assert.match(messages.accountDeletionErrorMessage(new h.MASEApiError('NEVER_EXPOSE', 'http', 404)), /not connected/);
  assert.match(messages.accountDeletionErrorMessage(new h.MASEApiError('NEVER_EXPOSE', 'unauthenticated', 403)), /not authorized/);
  assert.equal(messages.accountDeletionErrorMessage(Error('NEVER_EXPOSE')).includes('NEVER_EXPOSE'), false);
});
test('session purge happens only after server-confirmed deletion, with a generation check for newer users', () => {
  const context = readFileSync(resolve(root, 'store/AppContext.tsx'), 'utf8');
  assert.match(context, /await maseApi\.requestAccountDeletion\(confirmation\);[\s\S]*?generation !== sessionGeneration\.current\) return false;[\s\S]*?await endSession\(\)/);
  const layout = readFileSync(resolve(root, 'app/_layout.tsx'), 'utf8');
  assert.match(layout, /Stack\.Protected guard=\{!config\.isMockMode && role === 'patient' && featureEnabled\('accountDeletion'\)\}[\s\S]*?name="delete-account"/);
});
test('false capability prevents account eligibility and deletion requests', async () => {
  const h = harness({ capability: false });
  await assert.rejects(h.maseApi.requestAccountDeletion('DELETE'));
  assert.equal(h.calls.length, 0);
});
test('role and patient_id selectors are blocked at transport, including encoded query keys', async () => {
  const h = harness();
  for (const path of ['/api/v1/mobile/alerts?role=admin', '/api/v1/mobile/intake/progress?patient_id=other',
    '/api/v1/mobile/alerts?%72ole=admin']) await assert.rejects(h.maseApi.requestMobileFeature(path));
  await assert.rejects(h.maseApi.requestMobileFeature('/api/v1/mobile/alerts/read', {
    method: 'POST', body: JSON.stringify({ id: 'chart:synthetic', patient_id: 'other' }),
  }));
  assert.equal(h.calls.length, 0);
});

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
const contract = load('services/operationalContract.ts');
const admin = { actorType: 'staff', role: 'admin', id: 'synthetic-admin' };
const admissions = [
  { id: 'admission-1', patient_id: 'patient-1', status: 'pending_orientation', patients: { first_name: 'Synthetic', last_name: 'Patient' } },
  { id: 'active', patient_id: 'active-patient', status: 'active', patients: null },
];
const progress = {
  admission: { patient_id: 'patient-1', status: 'pending_orientation', src_otp_setup: {
    mobile_self_registration: { source: 'self_signup', review_status: 'pending_staff_review', admitted: false },
    pin: 'NEVER_EXPOSE', password: 'NEVER_EXPOSE', photo_url: 'NEVER_EXPOSE',
  } },
  progress: { orientation_progress: 45, assessment_data: 'NEVER_EXPOSE', completed_items: [1, 2] },
};
class ApiError extends Error {
  constructor(message, code, status) { super(message); this.code = code; this.status = status; }
}
function operations(actor = admin, overrides = {}) {
  const calls = [];
  const api = {
    getIntakeAdmissions: async () => { calls.push('admissions'); return admissions; },
    getIntakeProgress: async (id) => { calls.push(id); return progress; },
    getDevices: async () => { throw new ApiError('Unsupported', 'contract-unsupported'); },
    getNotifications: async () => { throw new ApiError('Unsupported', 'contract-unsupported'); },
    ...overrides,
  };
  return { calls, ...load('services/operationalApi.ts', {
    './maseApi': { maseApi: api, MASEApiError: ApiError },
    './operationalContract': contract,
    './session': { sessionStore: { getAccessToken: async () => actor ? 'synthetic-token' : null, getActorMetadata: async () => actor } },
  }) };
}

test('admin requires both staff actorType and exact admin session role', () => {
  assert.equal(contract.isAdminActor(admin), true);
  for (const actor of [null, { actorType: 'patient', role: 'admin' }, { actorType: 'staff', role: 'staff' },
    { actorType: 'staff', role: 'Admin' }, { actorType: 'staff', role: 'superadmin' }, { actorType: 'staff' }]) {
    assert.equal(contract.isAdminActor(actor), false);
  }
});
test('non-admin and signed-out callers cannot issue intake requests', async () => {
  for (const actor of [null, { actorType: 'patient', role: 'admin' }, { actorType: 'staff', role: 'staff' }]) {
    const h = operations(actor);
    assert.equal((await h.loadIntakeQueue()).status, 'error');
    assert.equal((await h.loadAdminCheckIns()).status, 'error');
    assert.equal(h.calls.length, 0);
  }
});
test('intake queue joins actual mobile admissions and progress, excludes active admissions and projects no secret fields', async () => {
  const h = operations();
  const feed = await h.loadIntakeQueue();
  assert.equal(feed.status, 'available');
  assert.equal(feed.data.length, 1);
  assert.equal(feed.data[0].progress, 45);
  assert.equal(feed.data[0].reviewStatus, 'pending_staff_review');
  assert.equal(feed.data[0].blockers[0], 'Pending staff review');
  assert.equal(feed.data[0].blockersAvailable, false);
  assert.equal(JSON.stringify(feed).includes('NEVER_EXPOSE'), false);
  assert.deepEqual(h.calls, ['admissions', 'patient-1']);
});
test('only backend-stamped pending self-registration is included; no clinical readiness is inferred', () => {
  const candidate = contract.parseIntakeCandidates(admissions)[0];
  for (const registration of [null, { source: 'self_signup', review_status: 'approved' },
    { source: 'self_signup', review_status: 'pending_staff_review', admitted: true },
    { source: 'unknown', review_status: 'pending_staff_review', admitted: false }]) {
    const input = structuredClone(progress);
    input.admission.src_otp_setup.mobile_self_registration = registration;
    assert.equal(contract.parseIntakeQueueItem(candidate, input), null);
  }
});
test('missing progress is unknown, not fabricated zero or completed', () => {
  const value = structuredClone(progress);
  value.progress = null;
  assert.equal(contract.parseIntakeQueueItem(contract.parseIntakeCandidates(admissions)[0], value).progress, null);
});
test('mismatched patient response and invalid progress fail closed', () => {
  const candidate = contract.parseIntakeCandidates(admissions)[0];
  const wrong = structuredClone(progress);
  wrong.admission.patient_id = 'other-patient';
  assert.throws(() => contract.parseIntakeQueueItem(candidate, wrong));
  for (const invalid of [-1, 101, '50', NaN]) {
    const input = structuredClone(progress);
    input.progress.orientation_progress = invalid;
    assert.throws(() => contract.parseIntakeQueueItem(candidate, input));
  }
});
test('404 admissions or progress shows not available yet instead of mock or empty data', async () => {
  for (const method of ['getIntakeAdmissions', 'getIntakeProgress']) {
    const h = operations(admin, { [method]: async () => { throw new ApiError('Not found', 'http', 404); } });
    const feed = await h.loadIntakeQueue();
    assert.equal(feed.status, 'not-available');
    assert.equal('data' in feed, false);
  }
});
test('403 and network failures are not disguised as an unavailable endpoint or an empty queue', async () => {
  for (const error of [new ApiError('PHI_DO_NOT_LOG', 'unauthenticated', 403), new Error('PHI_DO_NOT_LOG')]) {
    const feed = await operations(admin, { getIntakeAdmissions: async () => { throw error; } }).loadIntakeQueue();
    assert.equal(feed.status, 'error');
    assert.equal(JSON.stringify(feed).includes('PHI_DO_NOT_LOG'), false);
  }
});
test('missing devices, alerts and admin queue contracts do not create mock rows or call web-cookie endpoints', async () => {
  const h = operations();
  for (const loadFeed of [h.loadDevices, h.loadAlerts, h.loadAdminCheckIns]) {
    assert.equal((await loadFeed()).status, 'not-available');
  }
  assert.equal(h.calls.length, 0);
});
test('supported empty feeds are different from unavailable feeds', async () => {
  const h = operations(admin, { getIntakeAdmissions: async () => [], getDevices: async () => [], getNotifications: async () => [] });
  for (const loader of [h.loadDevices, h.loadAlerts, h.loadIntakeQueue]) {
    const result = await loader();
    assert.equal(result.status, 'available');
    assert.equal(result.data.length, 0);
  }
});
test('intake HTTP reads use existing bearer client and exact mobile contract URLs', async () => {
  const calls = [];
  const api = load('services/maseApi.ts', {
    '@/config/env': { config: { environment: 'production', isMockMode: false, apiBaseUrl: 'https://mase.test' } },
    '@/services/maseContract': load('services/maseContract.ts'),
    '@/services/appointmentContract': load('services/appointmentContract.ts'),
    '@/services/session': { sessionStore: { getAccessToken: async () => 'synthetic-token' } },
  }, {
    AbortController, setTimeout, clearTimeout, fetch: async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify([]), { headers: { 'content-type': 'application/json' } });
    },
  }).maseApi;
  await api.getIntakeAdmissions();
  await api.getIntakeProgress('synthetic/patient');
  assert.equal(calls[0].url, 'https://mase.test/api/v1/mobile/intake/patients');
  assert.equal(calls[1].url, 'https://mase.test/api/v1/mobile/intake/progress?patient_id=synthetic%2Fpatient');
  for (const call of calls) {
    assert.equal(call.init.method, 'GET');
    assert.equal(call.init.headers.Authorization, 'Bearer synthetic-token');
  }
});

test('admin routes are protected at navigator and screen levels before loading admin feeds', () => {
  const tabs = readFileSync(resolve(root, 'app/(tabs)/_layout.tsx'), 'utf8');
  const adminScreen = readFileSync(resolve(root, 'app/(tabs)/admin-tab.tsx'), 'utf8');
  const context = readFileSync(resolve(root, 'store/AppContext.tsx'), 'utf8');
  assert.match(tabs, /Tabs\.Protected guard=\{isAdmin\}[\s\S]*?name="admin-tab"/);
  assert.match(tabs, /Tabs\.Protected guard=\{false\}[\s\S]*?name="admin-tab"/);
  assert.match(adminScreen, /if \(!isAdmin\) return <Redirect href="\/" \/>;/);
  assert.match(context, /!config\.isMockMode && hasSession && isAdminActor\(sessionActor\)/);
  assert.match(context, /setSessionActor\(actor\)/);
  assert.match(context, /setSessionActor\(null\)/);
  assert.doesNotMatch(tabs, /Tabs\.Protected guard=\{config\.isMockMode\}/);
});
test('live alerts cannot mutate messaging read state; logout invalidates in-flight feeds', () => {
  const alerts = readFileSync(resolve(root, 'app/(tabs)/notifications.tsx'), 'utf8');
  const hook = readFileSync(resolve(root, 'hooks/useOperationalFeed.ts'), 'utf8');
  assert.match(alerts, /onPress=\{!config\.isMockMode \|\| n\.read \? undefined/);
  assert.match(hook, /if \(!active\.current \|\| sequence !== request\.current\) return/);
  assert.match(hook, /request\.current \+= 1/);
  assert.match(hook, /unsubscribe\(\)/);
  assert.match(hook, /clearInterval\(interval\)/);
});

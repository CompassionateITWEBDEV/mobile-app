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
const live = load('services/liveOperationsContract.ts');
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
const blockers = { patientId: 'patient-1', admissionStatus: 'pending_orientation', pending: true,
  blockers: [{ label: 'Capture patient photo', action: 'photo_capture' }],
  missingConsents: [{ formKey: 'consent-to-treatment', title: 'Consent to treatment', required: true }] };
const queue = { queue: [{ id: 'checkin-1', firstName: 'Synthetic', lastName: 'P.', checkInTime: '2026-10-12T12:00:00Z',
  status: 'waiting', queuePosition: 1, locationVerified: true, biometricVerified: null, mobilePhone: 'NEVER_EXPOSE', notes: 'NEVER_EXPOSE' }],
  appointments: [{ appointmentId: 'appointment-1', firstName: 'Synthetic', lastName: 'A.', appointmentTime: '14:00',
    appointmentType: 'Counseling', status: 'scheduled', patientNumber: 'NEVER_EXPOSE' }],
  stats: { totalWaiting: 1, averageWaitTime: 2, longestWaitTime: 3, patientsServedToday: 0,
    currentServiceRate: null, estimatedClearTime: 'Unknown' } };
const device = { id: 'device-1', source: 'patient_registered_devices', kind: 'patient_device', name: null, model: null,
  deviceType: 'phone', pairingStatus: null, connectionStatus: null, registrationStatus: 'active', lastSeenAt: null,
  batteryLevelPct: null, active: true, simulated: false, pushToken: 'NEVER_EXPOSE', pairingCode: 'NEVER_EXPOSE' };
const alert = { id: 'clinical:alert-1', source: 'clinical', title: 'Synthetic alert', message: 'Synthetic details',
  createdAt: null, priority: 'high', read: false, acknowledged: false, metadata: 'NEVER_EXPOSE' };
class ApiError extends Error {
  constructor(message, code, status) { super(message); this.code = code; this.status = status; }
}
function operations(actor = admin, overrides = {}) {
  const calls = [];
  const api = {
    getIntakeAdmissions: async () => { calls.push('admissions'); return admissions; },
    getIntakeProgress: async (id) => { calls.push(id); return progress; },
    getIntakeBlockers: async (id) => { calls.push(`blockers:${id}`); return blockers; },
    getAdminCheckInQueue: async () => { calls.push('mobile-queue'); return live.parseAdminQueue(queue); },
    getDevices: async () => { throw new ApiError('Unsupported', 'contract-unsupported'); },
    getNotifications: async () => { throw new ApiError('Unsupported', 'contract-unsupported'); },
    ...overrides,
  };
  return { calls, ...load('services/operationalApi.ts', {
    './maseApi': { maseApi: api, MASEApiError: ApiError },
    './operationalContract': contract,
    './liveOperationsContract': live,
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
  assert.equal(feed.data[0].blockers[0], 'Capture patient photo');
  assert.equal(feed.data[0].blockersAvailable, true);
  assert.equal(feed.data[0].missingConsents[0].title, 'Consent to treatment');
  assert.equal(JSON.stringify(feed).includes('NEVER_EXPOSE'), false);
  assert.deepEqual(h.calls, ['admissions', 'patient-1', 'blockers:patient-1']);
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
test('404 devices, alerts and admin queue feeds do not create mock rows or call web-cookie endpoints', async () => {
  const h = operations(admin, { getAdminCheckInQueue: async () => { throw new ApiError('Unavailable', 'http', 404); } });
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
    '@/services/liveOperationsContract': live,
    '@/services/accountDeletionContract': load('services/accountDeletionContract.ts'),
    '@/services/session': { sessionStore: { getAccessToken: async () => 'synthetic-token' } },
  }, {
    AbortController, URLSearchParams, setTimeout, clearTimeout, fetch: async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify([]), { headers: { 'content-type': 'application/json' } });
    },
  }).maseApi;
  await api.getIntakeAdmissions();
  await api.getIntakeProgress('synthetic/patient');
  await api.getIntakeBlockers('synthetic/patient');
  assert.equal(calls[0].url, 'https://mase.test/api/v1/mobile/intake/patients');
  assert.equal(calls[1].url, 'https://mase.test/api/v1/mobile/intake/progress?patient_id=synthetic%2Fpatient');
  assert.equal(calls[2].url, 'https://mase.test/api/v1/mobile/intake/blockers?patient_id=synthetic%2Fpatient');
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
test('logout invalidates in-flight feeds and mutation refresh does not race polling', () => {
  const hook = readFileSync(resolve(root, 'hooks/useOperationalFeed.ts'), 'utf8');
  assert.match(hook, /if \(!active\.current \|\| sequence !== request\.current\) return/);
  assert.match(hook, /request\.current \+= 1/);
  assert.match(hook, /unsubscribe\(\)/);
  assert.match(hook, /clearInterval\(interval\)/);
  assert.match(hook, /mutationBusy\.current/);
});

test('device registration and pairing are not fabricated as live connections; unknown battery stays unknown', () => {
  const result = live.parseDevices({ devices: [device] })[0];
  assert.equal(result.status, 'Registered');
  assert.equal(result.connectionStatus, null);
  assert.equal(result.battery, undefined);
  assert.equal(JSON.stringify(result).includes('NEVER_EXPOSE'), false);
  assert.equal(live.parseDevices({ devices: [{ ...device, registrationStatus: null, pairingStatus: 'paired' }] })[0].status, 'Unknown');
  assert.equal(live.parseDevices({ devices: [{ ...device, kind: 'wearable', source: 'wearable_devices', connectionStatus: 'online', batteryLevelPct: 82 }] })[0].status, 'Connected');
  for (const bad of ['true', 101, -1]) {
    const row = { ...device, ...(bad === 'true' ? { active: bad } : { batteryLevelPct: bad }) };
    assert.throws(() => live.parseDevices({ devices: [row] }));
  }
});
test('queue uses actual firstName/lastName, projects appointments/stats and keeps nullable verification flags', () => {
  const result = live.parseAdminQueue(queue);
  assert.equal(result.queue[0].patientLabel, 'Synthetic P.');
  assert.equal(result.queue[0].locationVerified, true);
  assert.equal(result.queue[0].biometricVerified, null);
  assert.equal(result.appointments[0].id, 'appointment-1');
  assert.equal(result.stats.currentServiceRate, null);
  assert.equal(JSON.stringify(result).includes('NEVER_EXPOSE'), false);
  assert.throws(() => live.parseAdminQueue({ ...queue, queue: [{ ...queue.queue[0], biometricVerified: 'false' }] }));
  assert.throws(() => live.parseAdminQueue({ ...queue, appointments: null }));
});
test('blockers verify patient identity and pending status; real empty blockers are not calculated readiness', () => {
  const item = contract.parseIntakeQueueItem(contract.parseIntakeCandidates(admissions)[0], progress);
  assert.throws(() => live.applyIntakeBlockers(item, { ...blockers, patientId: 'other-patient' }));
  assert.equal(live.applyIntakeBlockers(item, { ...blockers, pending: false, admissionStatus: 'active' }), null);
  const empty = live.applyIntakeBlockers(item, { ...blockers, blockers: [], missingConsents: [] });
  assert.equal(empty.blockersAvailable, true);
  assert.equal(empty.blockers.length, 0);
  assert.equal(empty.reviewStatus, 'pending_staff_review');
});
test('one unavailable blocker read preserves the intake row and explicitly marks blockers unknown', async () => {
  for (const status of [404, 403, 500]) {
    const result = await operations(admin, { getIntakeBlockers: async () => { throw new ApiError('NEVER_EXPOSE', 'http', status); } }).loadIntakeQueue();
    assert.equal(result.status, 'available');
    assert.equal(result.data[0].blockersAvailable, false);
    assert.ok(result.data[0].blockersError);
    assert.equal(result.data[0].blockers.length, 0);
    assert.equal(JSON.stringify(result).includes('NEVER_EXPOSE'), false);
  }
});
test('alerts validate source, flags and mutation identity without retaining raw metadata', () => {
  const result = live.parseAlerts({ alerts: [alert] })[0];
  assert.equal(result.kind, 'clinical');
  assert.equal(result.acknowledged, false);
  assert.equal(result.timestamp, 'Time unavailable');
  assert.equal(JSON.stringify(result).includes('NEVER_EXPOSE'), false);
  assert.throws(() => live.parseAlerts({ alerts: [{ ...alert, source: 'unknown' }] }));
  assert.throws(() => live.parseAlertMutation({ alert: { ...alert, id: 'other' } }, alert.id));
});
test('non-staff and signed-out sessions cannot mutate alerts', async () => {
  for (const actor of [null, { actorType: 'patient', role: 'admin' }]) {
    const result = await operations(actor, { markNotificationRead: async () => { throw Error('Must not run'); } }).updateAlert(alert.id, 'read');
    assert.equal(result.status, 'error');
  }
});
test('live feed HTTP reads and alert mutations use exact bearer endpoints, filters and {id} bodies, never messaging PATCH', async () => {
  const calls = [];
  const api = load('services/maseApi.ts', {
    '@/config/env': { config: { environment: 'production', isMockMode: false, apiBaseUrl: 'https://mase.test' } },
    '@/services/maseContract': load('services/maseContract.ts'),
    '@/services/appointmentContract': load('services/appointmentContract.ts'),
    '@/services/liveOperationsContract': live,
    '@/services/accountDeletionContract': load('services/accountDeletionContract.ts'),
    '@/services/session': { sessionStore: { getAccessToken: async () => 'synthetic-token' } },
  }, { AbortController, URLSearchParams, setTimeout, clearTimeout, fetch: async (url, init) => {
    calls.push({ url, init });
    const body = url.endsWith('/devices') ? { devices: [device] } : url.endsWith('/checkin/queue') ? queue
      : url.endsWith('/read') ? { alert: { ...alert, read: true } }
        : url.endsWith('/acknowledge') ? { alert: { ...alert, acknowledged: true } } : { alerts: [alert] };
    return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  } }).maseApi;
  assert.equal((await api.getDevices())[0].status, 'Registered');
  assert.equal((await api.getNotifications({ source: 'clinical', includeAcknowledged: true }))[0].source, 'clinical');
  assert.equal((await api.getAdminCheckInQueue()).queue.length, 1);
  await api.markNotificationRead(alert.id);
  await api.acknowledgeAlert(alert.id);
  assert.equal(calls[0].url, 'https://mase.test/api/v1/mobile/devices');
  assert.equal(calls[1].url, 'https://mase.test/api/v1/mobile/alerts?source=clinical&includeAcknowledged=true');
  assert.equal(calls[2].url, 'https://mase.test/api/v1/mobile/checkin/queue');
  for (const call of calls) assert.equal(call.init.headers.Authorization, 'Bearer synthetic-token');
  for (const call of calls.slice(3)) {
    assert.equal(call.init.method, 'POST');
    assert.deepEqual(JSON.parse(call.init.body), { id: alert.id });
    assert.equal(call.url.includes('/messages'), false);
  }
});

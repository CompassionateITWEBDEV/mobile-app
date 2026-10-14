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
  const code = ts.transpileModule(readFileSync(resolve(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(`(function(require,module,exports){${code}\n})`, globals)((name) => {
    assert.ok(name in imports, `Unexpected import: ${name}`);
    return imports[name];
  }, module, module.exports);
  return module.exports;
}
const contract = load('services/careContract.ts');
const binding = { actorId: 'fixture-patient', organizationId: 'fixture-org', actorType: 'patient', token: 'fixture-token' };
const scope = { actorId: binding.actorId, organizationId: binding.organizationId, actorType: binding.actorType };
const caps = { actorType: binding.actorType, organizationId: binding.organizationId,
  features: Object.fromEntries(contract.MOBILE_FEATURES.map((key) => [key, key !== 'evaSessions'])) };
const consents = { consents: ['facial_biometric', 'location', 'eva_recording'].map((consentKey) => ({
  consentKey, title: 'Synthetic consent', text: 'Synthetic document text', documentVersion: 'current-document-hash',
  decision: consentKey === 'eva_recording' ? null : 'consented', signedAt: consentKey === 'eva_recording' ? null : '2026-10-13T12:00:00Z',
})) };
const assignment = { id: 'bottle-1', bottleId: 'bottle-1', label: 'Assigned take-home bottle', instruction: 'Follow your care plan.' };
const assignmentRow = { id: assignment.id, kind: 'bottle', medicationName: 'Synthetic medication', bottleNumber: 1,
  doseAmount: 1, doseUnit: 'mg', scheduledDate: '2026-10-14', status: 'dispensed' };
const attempt = { id: 'attempt-1', assignmentId: assignment.id, bottleId: assignment.bottleId, status: 'started',
  bottleCheck: 'pending', faceCheck: 'pending', geofenceCheck: 'pending', consumption: 'pending' };
const bottleAttempt = { ...attempt, bottleCheck: 'passed' };
const faceAttempt = { ...bottleAttempt, faceCheck: 'passed' };
const passedAttempt = { ...faceAttempt, geofenceCheck: 'passed' };
const alert = { id: 'callback:alert-1', patientId: scope.actorId, source: 'callback',
  title: 'Contact your care team', message: 'Open your authorized instructions.', dueAt: '2026-10-15T12:00:00Z',
  createdAt: '2026-10-13T12:00:00Z', priority: 'high', read: false, acknowledged: false };
class MASEApiError extends Error {
  constructor(message, code, status) { super(message); this.code = code; this.status = status; }
}
function harness(overrides = {}) {
  let actor = { actorType: 'patient', id: binding.actorId, organizationId: binding.organizationId };
  let token = binding.token;
  const calls = [];
  const service = load('services/careApi.ts', {
    '@/config/env': { config: { isMockMode: overrides.mock ?? false } },
    '@/services/session': { sessionStore: { getActorMetadata: async () => actor, getAccessToken: async () => token } },
    '@/services/maseApi': { MASEApiError, maseApi: { requestMobileFeature: async (path, init, expected) => {
      calls.push({ path, init, expected });
      if (overrides.fetch) return overrides.fetch(path, init);
      if (path.endsWith('/capabilities')) return caps;
      if (path.endsWith('/consents')) return consents;
      if (path.endsWith('/assignments')) return { ...scope, assignments: [assignmentRow] };
      if (path.endsWith('/attempts')) return { ...scope, attempt };
      if (path.endsWith('/bottle-check')) return { attempt: bottleAttempt, matched: true };
      if (path.endsWith('/face-check')) return { attempt: faceAttempt, verified: true, livenessPassed: true };
      if (path.endsWith('/geofence-check')) return { attempt: passedAttempt, inside: true, distanceMeters: 12 };
      if (path.endsWith('/consumption')) return { attempt: { ...passedAttempt, consumption: 'recorded', status: 'recorded' }, recorded: true, consumedAt: '2026-10-13T12:00:00Z' };
      if (path.endsWith('/incidents')) return { incident: { id: 'incident-1', kind: JSON.parse(init.body).kind } };
      if (path.endsWith('/alerts')) return { alerts: [alert] };
      if (path.endsWith('/alerts/callback%3Aalert-1')) return { alert };
      if (path.endsWith('/alerts/read')) return { ...scope, alert: { ...alert, read: true } };
      if (path.endsWith('/alerts/acknowledge')) return { alert: { ...alert, acknowledged: true } };
      throw new MASEApiError('DO_NOT_DISPLAY', 'http', 404);
    } } },
    './careContract': contract,
  });
  return { ...service, calls, setActor: (next) => { actor = next; }, setToken: (next) => { token = next; } };
}
const setup = { binding, consents: contract.parseConsents(consents, binding), assignments: [assignment] };
test('Eva config accepts only explicit international patient/staff numbers; no URL injection or default', () => {
  assert.equal(contract.normalizeEvaPhone(undefined), null);
  assert.equal(contract.normalizeEvaPhone('+1 (202) 555-0140'), '+12025550140');
  for (const value of ['911', 'sales', 'tel:+12025550140', '+12025550140;evil', '+00000000000']) assert.equal(contract.normalizeEvaPhone(value), null);
});
test('capabilities and consents are explicit actor/org-bound booleans', () => {
  assert.equal(contract.parseCapabilities(caps, binding).takeHome, true);
  assert.equal(contract.parseConsents(consents, binding).facialBiometric, true);
  assert.throws(() => contract.parseConsents({ consents: [{ ...consents.consents[0], decision: 'true' }] }, binding));
  assert.throws(() => contract.parseCapabilities({ ...caps, actorId: 'other' }, binding));
  assert.throws(() => contract.parseCapabilities({ ...caps, organizationId: 'other' }, binding));
  const staff = { ...binding, actorType: 'staff' };
  assert.equal(contract.parseCapabilities({ ...caps, actorType: 'staff', takeHome: true }, staff).takeHome, false);
});
test('signed-out, mock, and staff callers cannot load a patient dose or make its requests', async () => {
  const signedOut = harness();
  signedOut.setActor(null);
  for (const h of [harness({ mock: true }), signedOut]) {
    assert.notEqual((await h.loadDoseSetup()).status, 'available');
    assert.equal(h.calls.length, 0);
  }
  const h = harness(); h.setActor({ id: 'staff', actorType: 'staff', organizationId: scope.organizationId });
  assert.notEqual((await h.loadDoseSetup()).status, 'available');
  assert.equal(h.calls.length, 0);
});
test('dose setup projects only own assignments and consent; cross-patient assignment fails closed', async () => {
  const h = harness();
  const result = await h.loadDoseSetup();
  assert.equal(result.status, 'available');
  assert.equal(result.data.assignments[0].id, assignment.id);
  assert.throws(() => contract.parseAssignments({ ...scope, assignments: [{ ...assignmentRow, patientId: 'other' }] }, binding));
  const projected = contract.parseAssignments({ ...scope, assignments: [{ ...assignmentRow, chart: 'DO_NOT_KEEP', token: 'DO_NOT_KEEP' }] }, binding);
  assert.equal(JSON.stringify(projected).includes('DO_NOT_KEEP'), false);
});
test('missing or revoked consent prevents attempt creation and every later check', async () => {
  const h = harness({ fetch: (path) => path.endsWith('/capabilities') ? caps :
    { consents: consents.consents.map((item) => item.consentKey === 'location' ? { ...item, decision: 'declined' } : item) } });
  await assert.rejects(h.startDoseAttempt(setup, assignment, 'operation-1'));
  await assert.rejects(async () => h.checkDoseFace(setup, bottleAttempt, 'YWFhYQ=='));
  assert.equal(h.calls.some((c) => /face-check|attempts$/.test(c.path)), false);
});
test('dose flow sends exact live bodies and trusts only matching server check states', async () => {
  const h = harness();
  assert.equal((await h.startDoseAttempt(setup, assignment, 'operation-1')).id, attempt.id);
  const bottle = await h.checkDoseBottle(setup, attempt, 'synthetic-qr-token');
  const face = await h.checkDoseFace(setup, bottle.attempt, 'YWFhYQ==');
  const location = await h.checkDoseLocation(setup, face.attempt, { latitude: 40, longitude: -74, accuracy: 8, capturedAt: new Date().toISOString() });
  const result = await h.submitDoseConsumption(setup, location.attempt, { bottle: true, face: true, location: true }, true);
  assert.equal(result.status, 'recorded');
  const request = h.calls.find((c) => c.path.endsWith('/consumption'));
  const body = JSON.parse(request.init.body);
  assert.equal(JSON.stringify(body), JSON.stringify({ attested: true }));
  const posted = (suffix) => JSON.parse(h.calls.find((c) => c.path.endsWith(suffix) && c.init.method === 'POST').init.body);
  assert.equal(JSON.stringify(posted('/attempts')), JSON.stringify({ bottleId: assignment.bottleId }));
  assert.equal(posted('/bottle-check').qrCodeData, 'synthetic-qr-token');
  assert.equal(posted('/face-check').imageDataUrl, 'data:image/jpeg;base64,YWFhYQ==');
  assert.equal(posted('/geofence-check').accuracyMeters, 8);
  for (const c of h.calls) {
    assert.equal(/take-home|patient_id|role=|view=care/.test(c.path), false);
    if (c.init.body) for (const key of ['patient_id', 'patientId', 'role', 'challengeId', 'operationId', 'proofId']) assert.equal(key in JSON.parse(c.init.body), false);
  }
  assert.equal('patientId' in body, false);
  assert.equal('imageData' in body, false);
  assert.ok(h.calls.every((c) => c.expected === binding.token));
});
test('malformed/mismatched attempts and inconsistent server pass responses cannot advance', async () => {
  assert.throws(() => contract.parseAttempt({ ...scope, attempt: { ...attempt, bottleId: 'other' } }, binding, assignment));
  assert.throws(() => contract.parseAttempt({ attempt: { ...attempt, bottleCheck: 'invented' } }, binding, assignment));
  assert.throws(() => contract.parseCheck({ attempt, matched: true }, binding, attempt, 'bottle'));
  const h = harness();
  await assert.rejects(h.submitDoseConsumption(setup, attempt, { bottle: false, face: false, location: false }, true));
  await assert.rejects(h.submitDoseConsumption(setup, passedAttempt, { bottle: true, face: true, location: true }, false));
  assert.equal(h.calls.length, 0);
});
test('face requires server liveness approval, not local device authentication', async () => {
  const h = harness({ fetch: (path) => path.endsWith('/capabilities') ? caps : path.endsWith('/consents') ? consents : {
    attempt: faceAttempt, verified: true, livenessPassed: false,
  } });
  await assert.rejects(h.checkDoseFace(setup, bottleAttempt, 'YWFhYQ=='));
});
test('unknown, stale, invalid location and a non-inside server result fail closed', async () => {
  const h = harness();
  for (const location of [
    { latitude: 40, longitude: -74, accuracy: null, capturedAt: new Date().toISOString() },
    { latitude: 140, longitude: -74, accuracy: 3, capturedAt: new Date().toISOString() },
    { latitude: 40, longitude: -74, accuracy: 3, capturedAt: '2000-01-01' },
  ]) await assert.rejects(async () => h.checkDoseLocation(setup, attempt, location));
  assert.equal(h.calls.length, 0);
  const invalid = harness({ fetch: (path) => path.endsWith('/capabilities') ? caps : path.endsWith('/consents') ? consents : {
    attempt: faceAttempt, inside: true, distanceMeters: 5,
  } });
  await assert.rejects(invalid.checkDoseLocation(setup, faceAttempt, { latitude: 40, longitude: -74, accuracy: 3, capturedAt: new Date().toISOString() }));
});
test('face/bottle/geofence failures stay false and incident acceptance must be explicit', async () => {
  const result = contract.parseCheck({ attempt: { ...attempt, bottleCheck: 'failed' }, matched: false }, binding, attempt, 'bottle');
  assert.equal(result.passed, false);
  assert.equal(result.staffAlertAccepted, false);
  const h = harness({ fetch: () => { throw new MASEApiError('DO_NOT_DISPLAY', 'http', 404); } });
  const report = await h.reportDoseIncident(setup, attempt, 'face_failed');
  assert.equal(report.status, 'not-available');
  assert.equal(JSON.stringify(report).includes('DO_NOT_DISPLAY'), false);
  assert.notEqual((await h.reportDoseIncident(setup, attempt, 'made_up')).status, 'available');
});
test('new account/token cannot inherit or complete another session verification', async () => {
  const h = harness();
  h.setActor({ id: 'other', actorType: 'patient', organizationId: scope.organizationId });
  await assert.rejects(h.checkDoseBottle(setup, attempt, 'qr'));
  assert.equal(h.calls.length, 0);
  h.setActor({ id: binding.actorId, actorType: 'patient', organizationId: scope.organizationId });
  h.setToken('new-session-token');
  await assert.rejects(h.submitDoseConsumption(setup, passedAttempt, { bottle: true, face: true, location: true }, true));
  assert.equal(h.calls.length, 0);
});
test('dose response does not mean completed until own bottle, biometric and inside-location are confirmed', () => {
  for (const completion of [{ status: 'ok' }, { status: 'recorded', attemptId: attempt.id, bottleId: attempt.bottleId, biometricPassed: false, locationResult: 'inside' }]) {
    assert.throws(() => contract.parseCompletion({ ...scope, completion }, binding, attempt));
  }
});
test('patients can only receive explicitly patient-visible own chart/callback alerts', async () => {
  const h = harness();
  const result = await h.loadCareAlerts();
  assert.equal(result.status, 'available');
  assert.equal(result.data.alerts[0].category, 'callback_policy');
   for (const bad of [{ ...alert, patientId: 'other' }, { ...alert, source: 'clinical' },
    { ...alert, organizationId: 'other' }, { ...alert, id: '../chart' }]) {
    assert.throws(() => contract.parseCareAlert(bad, binding));
  }
  assert.throws(() => contract.parseCareAlerts({ alerts: [{ ...alert, source: 'clinical' }] }, binding, contract.parseCapabilities(caps, binding)));
  const projected = contract.parseCareAlert({ ...alert, chart: 'DO_NOT_KEEP', fullName: 'DO_NOT_KEEP' }, binding);
  assert.equal(JSON.stringify(projected).includes('DO_NOT_KEEP'), false);
});
test('read and acknowledgment use bearer-scoped chart/callback IDs for patients', async () => {
  const h = harness();
  assert.equal((await h.mutateCareAlert(alert.id, 'read')).status, 'available');
  assert.equal((await h.mutateCareAlert(alert.id, 'acknowledge')).status, 'available');
  assert.equal(JSON.parse(h.calls.find((c) => c.path.endsWith('/acknowledge')).init.body).id, alert.id);
});
test('unsupported feeds remain unavailable rather than mock empty data or fake notifications', async () => {
  const h = harness({ fetch: () => { throw new MASEApiError('DO_NOT_DISPLAY', 'http', 404); } });
  assert.equal((await h.loadCareAlerts()).status, 'not-available');
  assert.equal((await h.loadDoseSetup()).status, 'not-available');
  assert.equal((await h.loadEvaConsents()).status, 'not-available');
  assert.equal((await h.saveMobileConsent(consents.consents[2], 'consented')).status, 'not-available');
});
test('push route/presentation is generic and does not route arbitrary paths or PHI payloads', () => {
  const push = load('services/carePush.ts', {
    'react-native': { Platform: { OS: 'web' } },
    'expo-notifications': { setNotificationHandler: () => {} },
    'expo-constants': { __esModule: true, default: {} },
    './careApi': { careFeed: async (fn) => { try { return { status: 'available', data: await fn() }; } catch { return { status: 'error' }; } } },
    './careContract': contract,
  });
  assert.equal(push.SAFE_PUSH_BODY, 'You have a new alert from your care team.');
  assert.equal(push.safeCarePush({ kind: 'care_alert', alertId: alert.id }), alert.id);
  for (const data of [{ kind: 'care_alert', alertId: '../patient/123' }, { kind: 'care_alert', path: '/chart' },
    { kind: 'care_alert', alertId: 'opaque-ref', patientName: 'DO_NOT_KEEP' }, { kind: 'clinical', patientName: 'DO_NOT_KEEP' }]) {
    assert.equal(push.safeCarePush(data), null);
  }
});
test('push registration completed after logout is never adopted into the next session', async () => {
  let resolveRegistration;
  let registrationStarted;
  const started = new Promise((resolve) => { registrationStarted = resolve; });
  const waiting = new Promise((resolve) => { resolveRegistration = resolve; });
  let detachRequests = 0;
  const push = load('services/carePush.ts', {
    'react-native': { Platform: { OS: 'ios' } },
    'expo-notifications': { setNotificationHandler: () => {}, requestPermissionsAsync: async () => ({ granted: true }),
      getExpoPushTokenAsync: async () => ({ data: 'synthetic-push-token' }) },
    'expo-constants': { __esModule: true, default: { easConfig: { projectId: 'synthetic-project' } } },
    './careContract': contract,
    './careApi': {
      careFeed: async (fn) => { try { return { status: 'available', data: await fn() }; } catch { return { status: 'error' }; } },
      bindSession: async () => binding, capabilities: async () => ({ push: true }),
      registerCarePush: async () => { registrationStarted(); return waiting; },
      unregisterCarePush: async () => { detachRequests++; },
    },
  });
  const pending = push.enableCarePush();
  await started;
  push.forgetCarePush();
  resolveRegistration({ binding, id: 'old-registration' });
  assert.equal((await pending).status, 'error');
  await push.detachCarePush();
  assert.equal(detachRequests, 0);
});
test('native capture deletes temporary files even if result is rejected; cache purge is session-scoped', async () => {
  let deleted = 0;
  class File { exists = true; delete() { deleted++; } }
  class Directory { exists = true; delete() { deleted++; } }
  const privacy = load('services/cameraPrivacy.ts', {
    'react-native': { Platform: { OS: 'ios' } }, 'expo-file-system': { File, Directory, Paths: { cache: 'file:///cache/' } },
  });
  assert.equal(await privacy.capturePrivateFace({ takePictureAsync: async () => ({ uri: 'file:///cache/Camera/synthetic.jpg', base64: 'synthetic-frame' }) }), 'synthetic-frame');
  await assert.rejects(privacy.capturePrivateFace({ takePictureAsync: async () => ({ uri: 'file:///cache/Camera/synthetic.jpg' }) }));
  assert.equal(deleted, 2);
  assert.equal(privacy.purgeCameraCache(), true);
  assert.equal(deleted, 3);
});
function doseHookHarness({ startFails = false, faceFails = false } = {}) {
  let cursor = 0, focus, appState, sessionEnd;
  let setupReads = 0, submissions = 0;
  const slots = [];
  const slot = (initial) => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = initial();
    return slots[index];
  };
  const react = {
    useState: (initial) => {
      const s = slot(() => ({ value: initial }));
      return [s.value, (next) => { s.value = typeof next === 'function' ? next(s.value) : next; }];
    },
    useRef: (initial) => slot(() => ({ current: initial })),
    useCallback: (fn, deps) => {
      const s = slot(() => ({ fn, deps }));
      if (deps.some((value, index) => value !== s.deps[index])) { s.fn = fn; s.deps = deps; }
      return s.fn;
    },
  };
  const hook = load('hooks/useDoseFlow.ts', {
    react,
    'expo-router': { useFocusEffect: (fn) => { focus = fn; } },
    'react-native': { AppState: { addEventListener: (_name, fn) => { appState = fn; return { remove() {} }; } } },
    '@/services/session': { subscribeToSession: (fn) => { sessionEnd = () => fn(false); return () => {}; } },
    '@/services/cameraPrivacy': { purgeCameraCache: () => true },
    '@/services/careApi': {
      loadDoseSetup: async () => { setupReads++; return { status: 'available', data: setup }; },
      careErrorMessage: () => 'Verification unavailable.',
      startDoseAttempt: async () => { if (startFails) throw Error('Synthetic 404'); return attempt; },
      checkDoseBottle: async () => ({ passed: true, attempt: bottleAttempt }),
      checkDoseFace: async () => ({ passed: !faceFails, attempt: faceAttempt, staffAlertAccepted: true }),
      checkDoseLocation: async () => ({ passed: true, attempt: passedAttempt }),
      reportDoseIncident: async () => ({ status: 'not-available', message: 'Not confirmed.' }),
      submitDoseConsumption: async () => { submissions++; return {}; },
    },
  });
  const render = () => { cursor = 0; return hook.useDoseFlow(); };
  render();
  return { render, mount: () => focus(), state: (value) => appState(value), endSession: () => sessionEnd(),
    get setupReads() { return setupReads; }, get submissions() { return submissions; } };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));
test('each false capability blocks its care endpoint before device or mutation requests', async () => {
  for (const feature of ['consents', 'takehome', 'alerts', 'pushDevices']) {
    const h = harness({ fetch: (path) => {
      assert.match(path, /capabilities$/);
      return { ...caps, features: { ...caps.features, [feature]: false } };
    } });
    if (feature === 'consents') assert.notEqual((await h.saveMobileConsent(consents.consents[2], 'consented')).status, 'available');
    if (feature === 'takehome') assert.notEqual((await h.loadDoseSetup()).status, 'available');
    if (feature === 'alerts') assert.notEqual((await h.loadCareAlerts()).status, 'available');
    if (feature === 'pushDevices') await assert.rejects(h.registerCarePush('ExponentPushToken[synthetic]', 'ios'));
    assert.equal(h.calls.some((call) => call.init.method === 'POST'), false);
  }
  assert.throws(() => contract.parseCapabilities({ ...caps, features: { ...caps.features, messages: 'true' } }, binding));
  assert.equal(contract.parseCapabilities(caps, binding).features.evaSessions, false);
});
test('consent save sends current EMR version and decision; 409 never fabricates agreement', async () => {
  let lastBody;
  const item = consents.consents[2];
  const h = harness({ fetch: (path, init) => {
    if (path.endsWith('/capabilities')) return caps;
    lastBody = JSON.parse(init.body);
    return { consent: { ...item, decision: lastBody.decision, signedAt: '2026-10-13T12:00:00Z' } };
  } });
  for (const decision of ['consented', 'declined']) {
    assert.equal((await h.saveMobileConsent(item, decision)).status, 'available');
    assert.equal(JSON.stringify(lastBody), JSON.stringify({ consentKey: 'eva_recording', decision, documentVersion: item.documentVersion }));
  }
  const stale = harness({ fetch: (path) => {
    if (path.endsWith('/capabilities')) return caps;
    throw new MASEApiError('Synthetic version mismatch.', 'http', 409);
  } });
  const result = await stale.saveMobileConsent(item, 'consented');
  assert.equal(result.status, 'error');
  assert.match(result.message, /Consent text may have changed/);
});
test('ordered checks and consumption reject incomplete or failed server states before sending', async () => {
  const h = harness();
  await assert.rejects(h.checkDoseFace(setup, attempt, 'YWFhYQ=='));
  await assert.rejects(h.checkDoseLocation(setup, bottleAttempt, { latitude: 40, longitude: -74, accuracy: 3, capturedAt: new Date().toISOString() }));
  await assert.rejects(h.checkDoseBottle(setup, { ...attempt, faceCheck: 'failed' }, 'qr'));
  await assert.rejects(h.submitDoseConsumption(setup, faceAttempt, { bottle: true, face: true, location: true }, true));
  assert.equal(h.calls.length, 0);
});
test('each negative check requires its matching incident; unsupported incident kinds never POST', async () => {
  for (const [stage, field, resultKey, kind, prior] of [
    ['bottle', 'bottleCheck', 'matched', 'bottle_mismatch', attempt],
    ['face', 'faceCheck', 'verified', 'face_failed', bottleAttempt],
    ['location', 'geofenceCheck', 'inside', 'outside_geofence', faceAttempt],
  ]) {
    const result = contract.parseCheck({ attempt: { ...prior, [field]: 'failed' }, [resultKey]: false,
      incident: { id: 'incident-1', kind } }, binding, prior, stage);
    assert.equal(result.passed, false);
    assert.equal(result.staffAlertAccepted, true);
  }
  const h = harness();
  for (const kind of ['camera_unavailable', 'location_unavailable', 'verification_unavailable']) {
    assert.equal((await h.reportDoseIncident(setup, attempt, kind)).status, 'error');
  }
  assert.equal(h.calls.length, 0);
  assert.equal((await h.reportDoseIncident(setup, attempt, 'face_failed')).status, 'available');
  assert.equal(JSON.stringify(JSON.parse(h.calls.find((c) => c.init.method === 'POST').init.body)), JSON.stringify({ attemptId: attempt.id, kind: 'face_failed' }));
});
test('push registration and removal send the Expo token with exact live contract bodies', async () => {
  const h = harness({ fetch: (path) => path.endsWith('/capabilities') ? caps :
    path.endsWith('/unregister') ? { unregistered: true } : { device: { id: 'device-1', registered: true } } });
  const token = 'ExponentPushToken[synthetic]';
  const registration = await h.registerCarePush(token, 'android');
  assert.equal(registration.token, token);
  await h.unregisterCarePush(binding, token);
  const posts = h.calls.filter((c) => c.init.method === 'POST');
  assert.equal(JSON.stringify(JSON.parse(posts[0].init.body)), JSON.stringify({ expoPushToken: token, platform: 'android' }));
  assert.equal(posts[1].path, '/api/v1/mobile/push/devices/unregister');
  assert.equal(JSON.stringify(JSON.parse(posts[1].init.body)), JSON.stringify({ expoPushToken: token }));
});
test('responses arriving after an account switch are rejected, and callback dueAt/null timestamps are preserved', async () => {
  const h = harness({ fetch: () => { h.setToken('other-session'); return caps; } });
  assert.equal((await h.loadCareAlerts()).status, 'error');
  const parsed = contract.parseCareAlert({ ...alert, createdAt: null }, binding);
  assert.equal(parsed.createdAt, null);
  assert.equal(parsed.dueAt, alert.dueAt);
});
test('unavailable attempt stays stopped across focus/background until explicit Start over', async () => {
  const h = doseHookHarness({ startFails: true });
  const blur = h.mount();
  await settle();
  await h.render().start(assignment.id);
  assert.equal(h.render().step, 'blocked');
  h.state('inactive'); h.state('active');
  await settle();
  assert.equal(h.render().step, 'blocked');
  assert.equal(h.setupReads, 1);
  h.state('background'); h.state('active');
  await settle();
  assert.equal(h.render().step, 'blocked');
  assert.equal(h.setupReads, 1);
  blur(); h.mount();
  await settle();
  assert.equal(h.render().step, 'blocked');
  assert.equal(h.setupReads, 1);
  await h.render().refresh();
  assert.equal(h.render().step, 'intro');
  assert.equal(h.setupReads, 2);
});
test('permission-dialog inactivity preserves the attempt; real background invalidates its proofs', async () => {
  const h = doseHookHarness();
  h.mount(); await settle();
  await h.render().start(assignment.id);
  assert.equal(h.render().step, 'scan');
  h.state('inactive'); h.state('active');
  await settle();
  assert.equal(h.render().step, 'scan');
  assert.equal(h.render().attempt.id, attempt.id);
  assert.equal(h.setupReads, 1);
  h.state('background'); h.state('active');
  await settle();
  assert.equal(h.render().step, 'intro');
  assert.equal(h.render().attempt, null);
  await h.render().confirmConsumption(true);
  assert.equal(h.submissions, 0);
});
test('failed facial verification blocks consumption and logout clears all dose state', async () => {
  const h = doseHookHarness({ faceFails: true });
  h.mount(); await settle();
  await h.render().start(assignment.id);
  await h.render().scanQr('synthetic-code');
  assert.equal(h.render().step, 'face');
  await h.render().verifyFace('synthetic-image');
  assert.equal(h.render().step, 'blocked');
  await h.render().confirmConsumption(true);
  assert.equal(h.submissions, 0);
  h.endSession();
  assert.equal(h.render().setup, null);
  assert.equal(h.render().attempt, null);
  assert.equal(h.render().completion, null);
  assert.equal(h.render().step, 'intro');
});

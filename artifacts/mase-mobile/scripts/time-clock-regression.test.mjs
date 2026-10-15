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
    assert.ok(name in imports, `Unexpected import ${name}`); return imports[name];
  }, module, module.exports);
  return module.exports;
}
const care = load('services/careContract.ts');
const types = load('types/timeClock.ts');
const contract = load('services/timeClockContract.ts', { './careContract': care, '@/types/timeClock': types });
const { MASEApiError } = load('services/maseApi.ts', {
  '@/config/env': { config: {} }, '@/services/maseContract': load('services/maseContract.ts'),
  '@/services/appointmentContract': load('services/appointmentContract.ts'),
  '@/services/liveOperationsContract': load('services/liveOperationsContract.ts'),
  '@/services/accountDeletionContract': load('services/accountDeletionContract.ts'),
  '@/services/session': { sessionStore: {} },
});
const binding = { actorId: 'staff-user', actorType: 'staff', organizationId: 'practice-a', token: 'synthetic-token' };
const none = (location_status = 'denied') => ({ location_status, latitude: null, longitude: null, accuracy_m: null });
const gps = { location_status: 'ok', latitude: 42.3314, longitude: -83.0458, accuracy_m: 12 };
const status = { employee_id: 'hr-employee-not-auth-user', status: 'not_clocked_in', status_label: 'Not Clocked In',
  helper_text: 'Next step: clock in to start the shift.', allowed_event_types: ['clock_in'], latest_event: null,
  server_time: '2026-10-15T13:00:00.000Z' };
const event = { id: 'event-1', event_type: 'clock_in', event_timestamp: '2026-10-15T12:00:00.000Z',
  latitude: gps.latitude, longitude: gps.longitude, accuracy_m: gps.accuracy_m };
const receipt = (flagged = false, flag_reason = null, evt = event) => ({
  success: true, flagged, flag_reason, event_type: evt.event_type, allowed_event_types: ['break_start', 'clock_out'], event: evt,
});
const historyRow = { ...event, event_date: '2026-10-15', event_time: '12:00:00', clock_location: 'Main clinic',
  geofence_status: 'inside', geofence_distance_meters: 18, geofence_reason: null,
  verification_status: 'recorded', review_status: null, matched_work_location_id: 'location-1',
  attendance_source: 'mobile_app', flagged: false, flag_reason: null };
function harness({ enabled = true, actor = binding, fetch } = {}) {
  let current = actor; const calls = [];
  const api = load('services/timeClockApi.ts', {
    './careApi': { bindSession: async () => { if (!current) throw new MASEApiError('Session required', 'unauthenticated', 401); return current; },
      capabilities: async () => ({ features: { staffTimeClock: enabled } }) },
    './maseApi': { MASEApiError, maseApi: { requestMobileFeature: async (path, init, token) => {
      calls.push({ path, init, token });
      if (fetch) return fetch(path, init);
      return path.endsWith('/status') ? status : path.includes('/history') ? { events: [historyRow] } : receipt();
    } } },
    './timeClockContract': contract,
  });
  return { ...api, calls, setActor: (next) => { current = next; } };
}
test('optional staffTimeClock capability defaults off without breaking original capabilities', () => {
  const features = Object.fromEntries(care.MOBILE_FEATURES.map((key) => [key, false]));
  const raw = { actorType: 'staff', organizationId: binding.organizationId, features };
  assert.equal(care.parseCapabilities(raw, binding).features.staffTimeClock, false);
  assert.equal(care.parseCapabilities({ ...raw, features: { ...features, staffTimeClock: true } }, binding).features.staffTimeClock, true);
  assert.throws(() => care.parseCapabilities({ ...raw, features: { ...features, staffTimeClock: 'true' } }, binding));
});
test('patient, signed-out and disabled capabilities cannot read or punch', async () => {
  for (const options of [{ enabled: false }, { actor: null }, { actor: { ...binding, actorType: 'patient' } }]) {
    const h = harness(options);
    assert.notEqual((await h.loadTimeClock()).status, 'available');
    assert.equal((await h.recordClockEvent(binding, 'clock_in', none())).kind, 'error');
    assert.equal(h.calls.length, 0);
  }
});
test('status/history use exact self-scoped paths and do not equate employee_id with auth user id', async () => {
  const h = harness(); const result = await h.loadTimeClock();
  assert.equal(result.status, 'available');
  assert.equal(result.data.status.employee_id, status.employee_id);
  assert.equal(h.calls[0].path, '/api/v1/mobile/time-clock/status');
  assert.equal(h.calls[1].path, '/api/v1/mobile/time-clock/history?limit=100');
  assert.ok(h.calls.every((c) => c.token === binding.token && c.init.method === 'GET' && c.init.body === undefined));
});
test('each of four events posts only the five exact fields, without actor/tenant selectors', async () => {
  for (const type of types.CLOCK_EVENTS) {
    const h = harness({ fetch: () => receipt(false, null, { ...event, event_type: type }) });
    assert.equal((await h.recordClockEvent(binding, type, { ...gps, employee_id: 'other', organizationId: 'other', role: 'admin' })).kind, 'saved');
    const call = h.calls[0];
    assert.equal(call.path, '/api/v1/mobile/time-clock/events');
    assert.equal(call.init.method, 'POST');
    assert.equal(call.token, binding.token);
    assert.deepEqual(JSON.parse(call.init.body), { event_type: type, ...gps });
  }
});
test('denied/unavailable/timeout all submit null coordinates and accept saved flagged responses', async () => {
  for (const reason of ['denied', 'unavailable', 'timeout']) {
    const h = harness({ fetch: () => receipt(true, reason, { ...event, latitude: null, longitude: null, accuracy_m: null }) });
    const result = await h.recordClockEvent(binding, 'clock_in', none(reason));
    assert.equal(result.kind, 'saved'); assert.equal(result.event.flagged, true); assert.equal(result.event.flag_reason, reason);
    assert.deepEqual(JSON.parse(h.calls[0].init.body), { event_type: 'clock_in', ...none(reason) });
  }
});
test('poor accuracy and outside-radius success are never client-rejected', async () => {
  for (const accuracy_m of [101, 800]) {
    const h = harness({ fetch: () => receipt(true, 'GPS fix exceeds the allowed accuracy.', { ...event, accuracy_m }) });
    assert.equal((await h.recordClockEvent(binding, 'clock_in', { ...gps, accuracy_m })).kind, 'saved');
  }
  const h = harness({ fetch: () => receipt(true, 'GPS is 2100m from Main clinic; allowed radius is 150m.') });
  const result = await h.recordClockEvent(binding, 'clock_in', gps);
  assert.equal(result.kind, 'saved'); assert.equal(result.event.flagged, true);
});
test('409 exposes server allowed events without fake success or an automatic second POST', async () => {
  const h = harness({ fetch: () => { throw new MASEApiError('Clock Out is not allowed', 'http', 409, ['clock_in']); } });
  const result = await h.recordClockEvent(binding, 'clock_out', none());
  assert.equal(result.kind, 'conflict'); assert.equal(JSON.stringify(result.allowed), '["clock_in"]');
  assert.equal('event' in result, false); assert.equal(h.calls.length, 1);
});
test('malformed success, wrong event, missing review reason and invalid transitions fail closed', () => {
  for (const value of [{}, { ...receipt(), success: false }, { ...receipt(), event_type: 'clock_out' },
    receipt(true, null), { ...receipt(), allowed_event_types: ['invented'] }]) {
    assert.throws(() => contract.parseClockSaved(value, 'clock_in'));
  }
  assert.throws(() => contract.parseClockStatus({ ...status, allowed_event_types: ['invented'] }));
  assert.throws(() => contract.parseClockStatus({ ...status, status: 'approved' }));
});
test('invalid, partial and fabricated GPS cannot be sent; unknown event types are refused', async () => {
  const h = harness();
  for (const location of [{ ...gps, latitude: 0, longitude: 0 }, { ...gps, latitude: null },
    { ...gps, accuracy_m: -1 }, { ...gps, latitude: 91 }, { ...gps, longitude: Infinity },
    { ...none(), latitude: 42 }, { ...gps, location_status: 'OK' }]) {
    assert.equal((await h.recordClockEvent(binding, 'clock_in', location)).kind, 'error');
  }
  assert.equal((await h.recordClockEvent(binding, 'invented', gps)).kind, 'error');
  assert.equal(h.calls.length, 0);
});
test('history errors including an error envelope with events:[] are not empty-history success', async () => {
  for (const mode of ['http', 'envelope']) {
    const h = harness({ fetch: (path) => {
      if (path.endsWith('/status')) return status;
      if (mode === 'http') throw new MASEApiError('Unable to load time clock history.', 'http', 500);
      return { error: 'Unable to load time clock history.', events: [] };
    } });
    const result = await h.loadTimeClock();
    assert.equal(result.status, 'available'); assert.equal(result.data.history, null); assert.ok(result.data.historyError);
  }
  const h = harness({ fetch: (path) => path.endsWith('/status') ? status : { events: [] } });
  assert.equal((await h.loadTimeClock()).data.history.length, 0);
});
test('history retains approved/rejected outcomes while dropping raw GPS and extra fields', () => {
  const data = contract.parseClockHistory({ events: [
    { ...historyRow, verification_status: 'approved', flagged: false },
    { ...historyRow, id: 'event-2', verification_status: 'rejected', flagged: false, private: 'DO_NOT_KEEP' },
  ] });
  assert.equal(data[0].verification_status, 'approved'); assert.equal(data[1].verification_status, 'rejected');
  for (const key of ['latitude', 'longitude', 'accuracy_m', 'matched_work_location_id', 'private']) assert.equal(key in data[1], false);
});
test('session changes invalidate late status and mutation responses', async () => {
  const h = harness({ fetch: () => { h.setActor({ ...binding, token: 'new-session' }); return status; } });
  assert.equal((await h.loadTimeClock()).status, 'error');
  const p = harness({ fetch: () => { p.setActor({ ...binding, organizationId: 'other' }); return receipt(); } });
  assert.equal((await p.recordClockEvent(binding, 'clock_in', gps)).kind, 'error');
});
test('400/401/403/500/network errors never fabricate a punch or replay mutations', async () => {
  for (const statusCode of [400, 401, 403, 500, undefined]) {
    const h = harness({ fetch: () => { throw new MASEApiError('Synthetic failure', 'http', statusCode); } });
    assert.equal((await h.recordClockEvent(binding, 'clock_in', gps)).kind, 'error');
    assert.equal(h.calls.length, 1);
  }
});
function locationHarness(overrides = {}, globals = {}) {
  let captures = 0;
  const service = load('services/timeClockLocation.ts', {
    'expo-location': { requestForegroundPermissionsAsync: async () => ({ granted: true }),
      hasServicesEnabledAsync: async () => true, Accuracy: { High: 4 },
      getCurrentPositionAsync: async () => { captures++; return { timestamp: Date.now(), coords: { latitude: 42, longitude: -83, accuracy: 300 } }; },
      ...overrides },
    './timeClockContract': contract,
  }, { setTimeout, clearTimeout, ...globals });
  return { ...service, get captures() { return captures; } };
}
test('location capture uses OS permission, never last-known GPS, preserves poor accuracy', async () => {
  const h = locationHarness(); assert.equal((await h.captureClockLocation()).accuracy_m, 300); assert.equal(h.captures, 1);
  const denied = locationHarness({ requestForegroundPermissionsAsync: async () => ({ granted: false }) });
  assert.equal((await denied.captureClockLocation()).location_status, 'denied'); assert.equal(denied.captures, 0);
});
test('location disabled, timeout, errors, null accuracy and stale fixes become allowed no-GPS payloads', async () => {
  const variants = [
    [locationHarness({ hasServicesEnabledAsync: async () => false }), 'unavailable'],
    [locationHarness({ getCurrentPositionAsync: async () => { throw { code: 3 }; } }), 'timeout'],
    [locationHarness({ getCurrentPositionAsync: async () => { throw { code: 1 }; } }), 'denied'],
    [locationHarness({ getCurrentPositionAsync: async () => { throw Error('GPS unavailable'); } }), 'unavailable'],
    [locationHarness({ getCurrentPositionAsync: async () => ({ timestamp: 0, coords: { latitude: 42, longitude: -83, accuracy: 1 } }) }), 'unavailable'],
    [locationHarness({ getCurrentPositionAsync: async () => ({ timestamp: Date.now(), coords: { latitude: 42, longitude: -83, accuracy: null } }) }), 'unavailable'],
    [locationHarness({ getCurrentPositionAsync: () => new Promise(() => {}) }, { setTimeout: (fn) => setTimeout(fn, 1) }), 'timeout'],
  ];
  for (const [h, reason] of variants) assert.equal(JSON.stringify(await h.captureClockLocation()), JSON.stringify(none(reason)));
});
test('HTTP transport preserves allowed types on 409 and does not retry a POST', async () => {
  const calls = [];
  const api = load('services/maseApi.ts', {
    '@/config/env': { config: { environment: 'production', isMockMode: false, apiBaseUrl: 'https://fixture.invalid' } },
    '@/services/maseContract': load('services/maseContract.ts'),
    '@/services/appointmentContract': load('services/appointmentContract.ts'),
    '@/services/liveOperationsContract': load('services/liveOperationsContract.ts'),
    '@/services/accountDeletionContract': load('services/accountDeletionContract.ts'),
    '@/services/session': { sessionStore: { getAccessToken: async () => binding.token } },
  }, { AbortController, setTimeout, clearTimeout, fetch: async (path, init) => {
    calls.push({ path, init }); return new Response(JSON.stringify({ error: 'Clock Out is not allowed', allowed_event_types: ['clock_in'] }), {
      status: 409, headers: { 'content-type': 'application/json' },
    });
  } }).maseApi;
  await assert.rejects(api.requestMobileFeature('/api/v1/mobile/time-clock/events', {
    method: 'POST', body: JSON.stringify({ event_type: 'clock_out', ...none() }),
  }, binding.token), (e) => e.status === 409 && JSON.stringify(e.allowedEventTypes) === '["clock_in"]');
  assert.equal(calls.length, 1); assert.equal(calls[0].init.headers.Authorization, `Bearer ${binding.token}`);
});
test('Home, navigator and route all protect staff time clock', () => {
  for (const file of ['app/(tabs)/index.tsx', 'app/_layout.tsx', 'app/time-clock.tsx']) {
    const source = readFileSync(resolve(root, file), 'utf8'); assert.match(source, /featureEnabled\('staffTimeClock'\)/);
  }
  const source = readFileSync(resolve(root, 'app/time-clock.tsx'), 'utf8');
  assert.match(source, /role !== 'staff'/); assert.match(source, /config\.isMockMode/);
  assert.doesNotMatch(source, /localStorage|AsyncStorage|SecureStore|consent|biometric/i);
});
function hookHarness({ location, record } = {}) {
  let cursor = 0, focus, state, logout, reads = 0, posts = 0;
  const slots = [];
  const slot = (init) => { const i = cursor++; if (!(i in slots)) slots[i] = init(); return slots[i]; };
  const react = {
    useState: (initial) => { const s = slot(() => ({ value: initial })); return [s.value, (next) => { s.value = typeof next === 'function' ? next(s.value) : next; }]; },
    useRef: (initial) => slot(() => ({ current: initial })),
    useCallback: (fn, deps) => {
      const s = slot(() => ({ fn, deps }));
      if (deps.some((v, i) => v !== s.deps[i])) { s.fn = fn; s.deps = deps; }
      return s.fn;
    },
  };
  const hook = load('hooks/useTimeClock.ts', {
    react, 'expo-router': { useFocusEffect: (fn) => { focus = fn; } },
    'react-native': { AppState: { currentState: 'active', addEventListener: (_name, fn) => { state = fn; return { remove() {} }; } } },
    '@/services/session': { subscribeToSession: (fn) => { logout = () => fn(false); return () => {}; } },
    '@/services/timeClockLocation': { captureClockLocation: location ?? (async () => none()) },
    '@/services/timeClockApi': {
      loadTimeClock: async () => { reads++; return { status: 'available', data: { binding, status, history: [], historyError: null } }; },
      recordClockEvent: async (...args) => { posts++; return record ? record(...args) : { kind: 'saved', ...contract.parseClockSaved(receipt(), 'clock_in') }; },
    },
  }, { setInterval: () => 1, clearInterval: () => {} });
  const render = () => { cursor = 0; return hook.useTimeClock(); };
  render();
  return { render, mount: () => focus(), state: (v) => state(v), logout: () => logout(), get reads() { return reads; }, get posts() { return posts; } };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));
test('hook suppresses duplicate taps, still punches with denied GPS, and preserves the 409 action list', async () => {
  let finish;
  const h = hookHarness({ location: () => new Promise((resolve) => { finish = resolve; }),
    record: async () => ({ kind: 'conflict', message: 'Conflict', allowed: ['break_end'] }) });
  h.mount(); await settle();
  const pending = h.render().punch('clock_in');
  await h.render().punch('clock_in');
  finish(none()); await pending;
  assert.equal(h.posts, 1);
  assert.equal(h.render().outcome.kind, 'conflict');
  assert.equal(JSON.stringify(h.render().allowed), '["break_end"]');
  assert.equal(h.render().busy, null);
  await h.render().refresh();
  assert.equal(h.render().outcome, null);
  assert.equal(JSON.stringify(h.render().allowed), '["clock_in"]');
});
test('permission-dialog inactivity does not cancel a punch; true background cancels GPS-before-POST', async () => {
  for (const transition of ['inactive', 'background']) {
    let finish;
    const h = hookHarness({ location: () => new Promise((resolve) => { finish = resolve; }) });
    h.mount(); await settle();
    const pending = h.render().punch('clock_in');
    h.state(transition); h.state('active');
    await h.render().punch('clock_in'); // Cannot bypass an outstanding operation on resume.
    finish(none()); await pending; await settle();
    assert.equal(h.posts, transition === 'inactive' ? 1 : 0);
    assert.equal(h.render().busy, null);
  }
});
test('logout clears state and prevents late GPS from sending; late POST cannot restore prior-session data', async () => {
  let finishGPS;
  const h = hookHarness({ location: () => new Promise((resolve) => { finishGPS = resolve; }) });
  h.mount(); await settle();
  const pending = h.render().punch('clock_in'); h.logout(); finishGPS(none()); await pending;
  assert.equal(h.posts, 0); assert.equal(h.render().feed, null); assert.equal(h.render().outcome, null);
  let finishPost;
  const p = hookHarness({ record: () => new Promise((resolve) => { finishPost = resolve; }) });
  p.mount(); await settle();
  const posting = p.render().punch('clock_in'); await settle(); p.logout();
  finishPost({ kind: 'saved', ...contract.parseClockSaved(receipt(), 'clock_in') }); await posting;
  assert.equal(p.render().feed, null); assert.equal(p.render().outcome, null); assert.equal(p.posts, 1);
});

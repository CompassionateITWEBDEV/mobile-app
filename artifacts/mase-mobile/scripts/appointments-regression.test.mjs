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
const contract = {
  appointments: '/api/v1/mobile/appointments', telehealth: '/api/v1/mobile/telehealth',
  checkin: '/api/v1/mobile/checkin', login: '/api/v1/mobile/auth/login', refresh: '/api/v1/mobile/auth/refresh',
};
function load(file, imports = {}) {
  const module = { exports: {} };
  const source = readFileSync(resolve(root, file), 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInThisContext(`(function(require,module,exports){${output}\n})`)((name) => {
    assert.ok(name in imports, `Unexpected dependency ${name}`);
    return imports[name];
  }, module, module.exports);
  return module.exports;
}
const parser = load('services/appointmentContract.ts');
const apiModule = load('services/maseApi.ts', {
  '@/config/env': { config: { environment: 'development', isMockMode: false, apiBaseUrl: 'https://mase.test' } },
  '@/services/maseContract': { MASE_ENDPOINTS: contract },
  '@/services/appointmentContract': parser,
  '@/services/liveOperationsContract': load('services/liveOperationsContract.ts'),
  '@/services/accountDeletionContract': load('services/accountDeletionContract.ts'),
  '@/services/session': { sessionStore: { getAccessToken: async () => 'synthetic-test-token' } },
});
const appointment = { id: 'server-appointment', title: 'Care appointment', dateLabel: 'Oct 6', timeLabel: '10:30 AM', locationLabel: 'Telehealth', eligibleForCheckIn: true, telehealthAvailable: true };
test('assignment validation accepts explicit null and only projects patient-safe fields', () => {
  assert.equal(parser.parseAppointmentAssignment({ appointment: null }), null);
  assert.deepEqual(parser.parseAppointmentAssignment({ appointment: { ...appointment, notes: 'private', providerJoinUrl: 'private' } }), appointment);
});
test('malformed assignment IDs, wrappers, and eligibility flags fail closed', () => {
  for (const input of [null, [], {}, { appointment: [] }, { appointment: { ...appointment, id: '' } }, { appointment: { ...appointment, telehealthAvailable: 'true' } }]) {
    assert.throws(() => parser.parseAppointmentAssignment(input));
  }
});
test('HTTP discovery and telehealth use bearer GET and exact server-issued ID', async () => {
  const calls = [];
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(url.includes('/appointments') ? { appointment } : { appointmentId: appointment.id, canJoin: true, closed: false, joinUrl: 'https://meeting.zoho.com/test' }), { headers: { 'content-type': 'application/json' } });
  };
  try {
    const api = new apiModule.HttpMASEApi('https://mase.test');
    const assigned = await api.getNextAppointment();
    await api.getTelehealthSession(assigned.id);
    assert.equal(calls[0].url, 'https://mase.test/api/v1/mobile/appointments');
    assert.equal(calls[1].url, 'https://mase.test/api/v1/mobile/telehealth?appointmentId=server-appointment');
    for (const call of calls) {
      assert.equal(call.init.method, 'GET');
      assert.equal(call.init.headers.Authorization, 'Bearer synthetic-test-token');
      assert.equal(call.init.body, undefined);
    }
  } finally { globalThis.fetch = oldFetch; }
});
test('telehealth unavailable, closed, and mismatched IDs fail before handoff', async () => {
  const oldFetch = globalThis.fetch;
  try {
    for (const override of [{ canJoin: false }, { closed: true }, { appointmentId: 'other' }]) {
      globalThis.fetch = async () => new Response(JSON.stringify({ appointmentId: appointment.id, canJoin: true, closed: false, joinUrl: 'https://meeting.zoho.com/test', ...override }), { headers: { 'content-type': 'application/json' } });
      await assert.rejects(new apiModule.HttpMASEApi('https://mase.test').getTelehealthSession(appointment.id));
    }
  } finally { globalThis.fetch = oldFetch; }
});
test('self check-in still sends an empty body when no appointment is assigned', async () => {
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    assert.equal(init.method, 'POST');
    assert.deepEqual(JSON.parse(init.body), {});
    return new Response(JSON.stringify({ success: true, queueId: 'queue-1', checkInTime: '2026-10-06T12:00:00Z', status: 'waiting' }), { headers: { 'content-type': 'application/json' } });
  };
  try { assert.equal(await new apiModule.HttpMASEApi('https://mase.test').submitCheckIn(), 'Waiting'); }
  finally { globalThis.fetch = oldFetch; }
});
test('patient refresh and navigation use actual assignment rather than a fabricated ID', () => {
  const context = readFileSync(resolve(root, 'store/AppContext.tsx'), 'utf8');
  const home = readFileSync(resolve(root, 'app/(tabs)/index.tsx'), 'utf8');
  assert.match(context, /selectedRole === 'patient'[\s\S]*?maseApi\.getNextAppointment/);
  assert.match(context, /setAppointment\(assignment\.value\)/);
  assert.match(home, /appointment\?\.telehealthAvailable/);
  assert.match(home, /params: \{ appointmentId: appointment\.id \}/);
});

test('future assignments preserve enabled live self check-in and omit the future ID', async () => {
  const future = { ...appointment, id: 'future-appointment', dateLabel: 'Oct 7', eligibleForCheckIn: false };
  assert.equal(parser.getCheckInAppointmentId(future), undefined);
  assert.equal(parser.getCheckInAppointmentId(null), undefined);
  assert.equal(parser.getCheckInAppointmentId(appointment), appointment.id);
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    assert.deepEqual(JSON.parse(init.body), {});
    return new Response(JSON.stringify({ success: true, queueId: 'queue-today', checkInTime: '2026-10-06T12:00:00Z', status: 'waiting' }), { headers: { 'content-type': 'application/json' } });
  };
  try {
    assert.equal(await new apiModule.HttpMASEApi('https://mase.test').submitCheckIn(parser.getCheckInAppointmentId(future)), 'Waiting');
  } finally { globalThis.fetch = oldFetch; }
  const screen = readFileSync(resolve(root, 'app/check-in.tsx'), 'utf8');
  const context = readFileSync(resolve(root, 'store/AppContext.tsx'), 'utf8');
  assert.match(screen, /label=\{selfCheckIn \? 'Self check in for today'/);
  assert.match(screen, /disabled=\{isDevelopmentMockMode && Boolean\(appointment && !appointment\.eligibleForCheckIn\)\}/);
  assert.match(context, /maseApi\.submitCheckIn\(getCheckInAppointmentId\(appointment\)\)/);
});

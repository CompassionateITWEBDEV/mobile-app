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
  vm.runInNewContext(`(function(require,module,exports){${code}\n})`, { URL, ...globals })((name) => {
    assert.ok(name in imports, `Unexpected import ${name}`); return imports[name];
  }, module, module.exports);
  return module.exports;
}
const care = load('services/careContract.ts');
const types = load('types/groupActivities.ts');
const contract = load('services/groupActivityContract.ts', { './careContract': care, '@/types/groupActivities': types });
const kinds = Object.keys(types.ACTIVITY_TITLES);
const binding = { actorId: 'synthetic-patient', organizationId: 'SRC-TEST-synthetic', actorType: 'patient', token: 'synthetic-token' };
const states = {
  jeopardy: { kind: 'jeopardy', nicknames: ['River'], categories: [{ id: 'c', title: 'Coping', tone: 'amber', clues: [{ id: 'q', value: 100, prompt: 'Name a coping skill.', revealed: false }] }], activeClueId: 'q', teams: [{ id: 'team', name: 'Teal Team', score: 0, members: ['River'] }] },
  card_battle: { kind: 'card_battle', nicknames: ['River', 'Otter'], cards: [{ id: 'card', scenario: 'A stressful day' }], index: 0, pitches: [{ nickname: 'Otter', text: 'Take a breath' }], votes: [], votesLocked: false, groupPoints: 0 },
  values_auction: { kind: 'values_auction', nicknames: ['River'], purse: 100, lots: [{ id: 'lot', title: 'Kindness', detail: 'Care for others', highBid: null, closed: false }], activeLotId: 'lot', spent: {} },
  two_truths: { kind: 'two_truths', nicknames: ['River'], submissions: [], focusNickname: null, guesses: [] },
  streak_board: { kind: 'streak_board', nicknames: ['River'], groupPoints: 0, goals: [{ id: 'goal', label: 'Support the group', points: 10, completed: false }], checkedIn: [] },
};
const snapshot = (kind = 'card_battle', extra = {}) => ({
  activityId: 'activity-1', activityType: kind, status: 'in_progress', joinCode: 'ABC123', mode: 'in_person',
  rev: 1, updatedAt: '2026-10-17T12:00:00.000Z', publicState: states[kind], yourNickname: 'River', ...extra,
});
const home = { activities: [{ activityId: 'activity-1', activityType: 'card_battle', title: 'Coping Skills Card Battle', status: 'in_progress', joinCode: 'ABC123', mode: 'in_person' }],
  badges: [{ id: 'badge-1', label: 'Showed Up', sub: 'Attended group · Oct 17', accent: 'emerald' }], activityPoints: 10 };
class ApiError extends Error { constructor(message, code = 'http', status) { super(message); this.code = code; this.status = status; } }
function apiHarness({ fetch, mock = false, actor = binding } = {}) {
  const calls = []; let current = actor;
  const api = load('services/groupActivityApi.ts', {
    '@/config/env': { config: { isMockMode: mock } },
    './careApi': { bindSession: async () => { if (!current) throw new ApiError('Signed out', 'unauthenticated', 401); return current; } },
    './maseApi': { MASEApiError: ApiError, maseApi: { requestGroupActivity: async (path, init, token) => {
      calls.push({ path, init, token });
      if (fetch) return fetch(path, init);
      return path.endsWith('/activity-badges') ? { badges: home.badges } : path.endsWith('/group-activities') ? home : { activity: snapshot() };
    } } },
    './careContract': care, './groupActivityContract': contract,
  });
  return { ...api, calls, setActor: (next) => { current = next; } };
}
test('all five exact public state types parse; unknown games/statuses/malformed state fail', () => {
  for (const kind of kinds) assert.equal(contract.parseActivity(snapshot(kind)).publicState.kind, kind);
  for (const value of [snapshot('card_battle', { status: 'invented' }), snapshot('card_battle', { activityType: 'jeopardy' }), snapshot('card_battle', { publicState: {} })]) assert.throws(() => contract.parseActivity(value));
});
test('nickname-only public payloads reject identifiers, PHI text, rankings and host attendees', () => {
  for (const field of ['patientId', 'first_name', 'fullName', 'dob', 'email', 'phone', 'mrn', 'individual_scores', 'attendees']) {
    assert.throws(() => contract.parseActivity(snapshot('streak_board', { publicState: { ...states.streak_board, [field]: 'not-public' } })));
  }
  for (const text of ['person@example.test', '123-45-6789', '555-222-3333', '2000-01-01']) assert.throws(() => contract.activityText(text));
  for (const name of ['', 'A', 'patient1', 'MRN123', 'person@example.test']) assert.throws(() => contract.nickname(name));
  assert.equal(contract.nickname('  Calm   Otter '), 'Calm Otter');
});
test('session links are parsed, never fetched; reject foreign hosts, demo links, credentials and path spoofing', () => {
  assert.equal(contract.parseJoinInput('abc123').joinCode, 'ABC123');
  assert.equal(contract.parseJoinInput('https://mase-emr.com/patient-portal/group-activity?activity=activity-1').activityId, 'activity-1');
  for (const url of ['https://other.test/patient-portal/group-activity?activity=a', 'https://mase-emr.com.evil.test/patient-portal/group-activity?activity=a',
    'https://user@mase-emr.com/patient-portal/group-activity?activity=a', 'http://mase-emr.com/patient-portal/group-activity?activity=a',
    'https://mase-emr.com/patient-portal/group-activity?demo=1&activity=a', 'https://mase-emr.com/other?activity=a']) assert.throws(() => contract.parseJoinInput(url));
});
test('participant actions use server nickname and only exact move fields; host/award actions refused', () => {
  const actions = [
    ['card_battle', { type: 'card_pitch', nickname: 'Other', text: 'Take a breath', patient_id: 'other' }],
    ['card_battle', { type: 'card_vote', nickname: 'Other', pitchNickname: 'Otter' }],
    ['values_auction', { type: 'auction_bid', nickname: 'Other', amount: 10 }],
    ['two_truths', { type: 'truths_submit', nickname: 'Other', statements: ['I enjoy art', 'I enjoy walks', 'Practice patience'], goalIndex: 2 }],
    ['two_truths', { type: 'truths_guess', guesser: 'Other', guessedIndex: 1 }],
    ['streak_board', { type: 'streak_check_in', nickname: 'Other' }],
  ];
  for (const [kind, value] of actions) {
    const result = contract.participantAction(value, snapshot(kind));
    assert.equal(result.nickname ?? result.guesser, 'River'); assert.equal('patient_id' in result, false);
  }
  for (const type of ['host_start', 'jeopardy_select', 'jeopardy_award', 'streak_complete_goal', 'streak_add_group_points', 'award_badge']) assert.throws(() => contract.participantAction({ type }, snapshot()));
  for (const status of ['lobby', 'review', 'closed']) assert.throws(() => contract.participantAction(actions[0][1], snapshot('card_battle', { status })));
  assert.throws(() => contract.participantAction({ type: 'auction_bid', amount: 101 }, snapshot('values_auction')));
  assert.throws(() => contract.participantAction({ type: 'auction_bid', amount: 1.5 }, snapshot('values_auction')));
});
test('broadcast rejects wrong channel, stale revisions and unsafe state; same revision can carry a newer host status', () => {
  const current = snapshot();
  assert.equal(contract.applyBroadcast(current, { ...current, activityId: 'other', rev: 2 }), current);
  assert.equal(contract.applyBroadcast(current, { ...current, rev: 0 }), current);
  assert.equal(contract.applyBroadcast(current, current), current);
  assert.equal(contract.applyBroadcast(current, { ...current, rev: 2 }).rev, 2);
  assert.equal(contract.applyBroadcast(current, { ...current, status: 'review', updatedAt: '2026-10-17T12:00:01Z' }).status, 'review');
  assert.throws(() => contract.applyBroadcast(current, { ...current, rev: 2, publicState: { ...states.card_battle, patientId: 'other' } }));
});
test('live-only patient session is required before any game request', async () => {
  for (const options of [{ mock: true }, { actor: { ...binding, actorType: 'staff' } }, { actor: null }]) {
    const h = apiHarness(options); await assert.rejects(h.bindActivitySession()); assert.equal(h.calls.length, 0);
  }
});
test('exact game paths, bearer and own badge selector; no client award route', async () => {
  const h = apiHarness(); const result = await h.loadActivityHome(binding);
  assert.equal(result.home.badges.length, 1); assert.equal(result.badgeError, null);
  assert.deepEqual(h.calls.map((c) => c.path), ['/api/patient-portal/group-activities', '/api/patients/synthetic-patient/activity-badges']);
  await h.joinActivity(binding, 'abc123', 'River');
  assert.deepEqual(JSON.parse(h.calls.at(-1).init.body), { joinCode: 'ABC123', nickname: 'River' });
  await h.getActivity(binding, 'activity-1');
  await h.sendActivityAction(binding, snapshot(), { type: 'card_pitch', nickname: 'Wrong', text: 'Take a breath' });
  assert.equal(h.calls.at(-1).path, '/api/patient-portal/group-activities/activity-1');
  assert.deepEqual(JSON.parse(h.calls.at(-1).init.body), { action: { type: 'card_pitch', nickname: 'River', text: 'Take a breath' } });
  assert.ok(h.calls.every((c) => c.token === binding.token));
  assert.ok(h.calls.every((c) => !c.path.includes('award')));
});
test('session link joins by roster-scoped code; unavailable ID cannot invent a join', async () => {
  const h = apiHarness();
  await h.joinActivity(binding, 'https://mase-emr.com/patient-portal/group-activity?activity=activity-1', 'River');
  assert.deepEqual(JSON.parse(h.calls.at(-1).init.body), { joinCode: 'ABC123', nickname: 'River' });
  await assert.rejects(h.joinActivity(binding, 'https://mase-emr.com/patient-portal/group-activity?activity=missing', 'River'));
  assert.equal(h.calls.filter((c) => c.init.method === 'POST').length, 1);
});
test('badge access failure keeps authoritative patient-feed awards, not invented zero/empty success', async () => {
  const h = apiHarness({ fetch: (path) => { if (path.endsWith('/activity-badges')) throw new ApiError('Staff-only', 'http', 403); return home; } });
  const result = await h.loadActivityHome(binding);
  assert.equal(result.home.activityPoints, 10); assert.equal(result.home.badges.length, 1); assert.ok(result.badgeError);
  const failed = apiHarness({ fetch: () => { throw new ApiError('No access', 'http', 401); } });
  await assert.rejects(failed.loadActivityHome(binding)); assert.equal(failed.calls.length, 1);
});
test('mutations fail without replay or fabricated success; late sessions cannot commit', async () => {
  for (const status of [400, 401, 403, 409, 500]) {
    const h = apiHarness({ fetch: () => { throw new ApiError('Private server text', 'http', status); } });
    await assert.rejects(h.sendActivityAction(binding, snapshot(), { type: 'card_pitch', nickname: 'River', text: 'Breathe' }));
    assert.equal(h.calls.length, 1); assert.doesNotMatch(h.activityError(new ApiError('Private server text', 'http', status)), /Private server text/);
  }
  const h = apiHarness({ fetch: () => { h.setActor({ ...binding, organizationId: 'other' }); return { activity: snapshot() }; } });
  await assert.rejects(h.getActivity(binding, 'activity-1'));
});
test('game transport uses exact allowlist, omits ambient portal cookies and never retries/clears mobile session', async () => {
  const calls = []; let cleared = 0;
  const module = load('services/maseApi.ts', {
    '@/config/env': { config: { environment: 'production', isMockMode: false, apiBaseUrl: 'https://fixture.invalid' } },
    '@/services/maseContract': load('services/maseContract.ts'), '@/services/appointmentContract': load('services/appointmentContract.ts'),
    '@/services/liveOperationsContract': load('services/liveOperationsContract.ts'), '@/services/accountDeletionContract': load('services/accountDeletionContract.ts'),
    '@/services/session': { sessionStore: { getAccessToken: async () => binding.token, clearIfMatches: async () => { cleared++; } } },
  }, { AbortController, setTimeout, clearTimeout, fetch: async (url, init) => { calls.push({ url, init }); return new Response('{"error":"Portal login required"}', { status: 401, headers: { 'content-type': 'application/json' } }); } });
  for (const method of ['GET', 'POST']) await assert.rejects(module.maseApi.requestGroupActivity('/api/patient-portal/group-activities/activity-1', { method }, binding.token));
  assert.equal(calls.length, 2); assert.equal(cleared, 0);
  assert.ok(calls.every((c) => c.init.credentials === 'omit' && c.init.headers.Authorization === `Bearer ${binding.token}`));
  for (const path of ['/api/group-activities/host', '/api/patient-portal/group-activities/../../other', '/api/patients/other/activity-badges/award']) await assert.rejects(module.maseApi.requestGroupActivity(path, { method: 'POST' }, binding.token));
  assert.equal(calls.length, 2);
});
test('native realtime mirrors channel and event and removes channel on cleanup', () => {
  let channelName, event, handler, disposed = 0, settings, received;
  const channel = { on: (_type, filter, cb) => { event = filter.event; handler = cb; return channel; }, subscribe: (cb) => { cb('SUBSCRIBED'); return channel; } };
  const real = load('services/groupActivityRealtime.ts', {
    '@supabase/supabase-js': { createClient: (_url, _key, options) => { settings = options; return { channel: (name) => { channelName = name; return channel; }, removeChannel: async () => { disposed++; }, realtime: { disconnect() {} } }; } },
    '@/config/env': { config: { activityRealtimeUrl: 'https://fixture.invalid', activityRealtimeAnonKey: 'synthetic-public-key' } },
  });
  const stop = real.subscribeActivityBroadcast('activity-1', (value) => { received = value; }, () => {});
  assert.equal(channelName, 'group-activity:activity-1'); assert.equal(event, 'snapshot');
  assert.equal(settings.auth.persistSession, false);
  handler({ payload: { rev: 2 } }); assert.equal(received.rev, 2);
  stop(); received = null; handler({ payload: { rev: 3 } }); assert.equal(received, null); assert.equal(disposed, 1);
});
test('live routes select existing live workflows; games have patient guard and no persisted state', () => {
  for (const [file, feature, live] of [['intake', 'intake', 'LiveIntakeScreen'], ['take-home', 'takehome', 'LiveTakeHomeScreen']]) {
    const source = readFileSync(resolve(root, `app/${file}.tsx`), 'utf8');
    assert.match(source, new RegExp(`featureEnabled\\('${feature}'\\)`));
    assert.match(source, /role !== 'patient'/); assert.match(source, new RegExp(`config.isMockMode \\? .* : <${live}`));
  }
  const route = readFileSync(resolve(root, 'app/group-activity.tsx'), 'utf8');
  assert.match(route, /role !== 'patient'/); assert.match(route, /!hasSession/); assert.match(route, /config.isMockMode/);
  for (const file of ['hooks/useGroupActivities.ts', 'services/groupActivityApi.ts', 'services/groupActivityRealtime.ts']) {
    assert.doesNotMatch(readFileSync(resolve(root, file), 'utf8'), /AsyncStorage|SecureStore|localStorage|console\.log/);
  }
});

function hookHarness({ join, send, get } = {}) {
  let cursor = 0, focus, state, logout, poll, broadcast, joins = 0, posts = 0, removed = 0;
  const slots = [];
  const slot = (init) => { const i = cursor++; if (!(i in slots)) slots[i] = init(); return slots[i]; };
  const react = {
    useState: (initial) => { const s = slot(() => ({ value: initial })); return [s.value, (v) => { s.value = typeof v === 'function' ? v(s.value) : v; }]; },
    useRef: (initial) => slot(() => ({ current: initial })),
    useCallback: (fn, deps) => { const s = slot(() => ({ fn, deps })); if (deps.some((v, i) => v !== s.deps[i])) { s.fn = fn; s.deps = deps; } return s.fn; },
  };
  const hook = load('hooks/useGroupActivities.ts', {
    react, 'expo-router': { useFocusEffect: (fn) => { focus = fn; } },
    'react-native': { AppState: { currentState: 'active', addEventListener: (_event, fn) => { state = fn; return { remove() {} }; } } },
    '@/services/session': { subscribeToSession: (fn) => { logout = () => fn(false); return () => {}; } },
    '@/services/groupActivityContract': contract,
    '@/services/groupActivityRealtime': { subscribeActivityBroadcast: (_id, fn, status) => { broadcast = fn; status('Live updates connected'); return () => { removed++; }; } },
    '@/services/groupActivityApi': {
      bindActivitySession: async () => binding, activityError: () => 'Not confirmed',
      loadActivityHome: async () => ({ home, badgeError: null }),
      getActivity: async () => get ? get() : snapshot('card_battle', { rev: 2 }),
      joinActivity: async () => { joins++; return join ? join() : snapshot(); },
      sendActivityAction: async () => { posts++; return send ? send() : snapshot('card_battle', { rev: 3 }); },
    },
  }, { setInterval: (fn) => { poll = fn; return 1; }, clearInterval() {} });
  const render = () => { cursor = 0; return hook.useGroupActivities(); };
  render();
  return { render, mount: () => focus(), state: (v) => state(v), logout: () => logout(), poll: () => poll(),
    broadcast: (value) => broadcast(value), get joins() { return joins; }, get posts() { return posts; }, get removed() { return removed; } };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));
test('hook suppresses duplicate joins and moves, clears on logout and ignores late mutation responses', async () => {
  let finish;
  const h = hookHarness({ send: () => new Promise((resolve) => { finish = resolve; }) });
  h.mount(); await settle();
  await h.render().join('ABC123', 'River');
  const pending = h.render().send({ type: 'card_pitch', nickname: 'River', text: 'Breathe' }); await settle();
  await h.render().send({ type: 'card_pitch', nickname: 'River', text: 'Breathe' });
  assert.equal(h.posts, 1);
  h.logout(); finish(snapshot('card_battle', { rev: 3 })); await pending;
  assert.equal(h.render().activity, null); assert.equal(h.render().home, null);
  assert.ok(h.removed > 0);
  let finishJoin;
  const j = hookHarness({ join: () => new Promise((resolve) => { finishJoin = resolve; }) });
  j.mount(); await settle();
  const joining = j.render().join('ABC123', 'River'); await settle();
  await j.render().join('ABC123', 'River'); assert.equal(j.joins, 1);
  finishJoin(snapshot()); await joining;
});
test('background clears private view state and resumes via authorized GET, never replays the move', async () => {
  let finish;
  const h = hookHarness({ send: () => new Promise((resolve) => { finish = resolve; }) });
  h.mount(); await settle(); await h.render().join('ABC123', 'River');
  const pending = h.render().send({ type: 'card_pitch', nickname: 'River', text: 'Breathe' }); await settle();
  h.state('background'); assert.equal(h.render().activity, null);
  h.state('active'); await h.render().send({ type: 'card_pitch', nickname: 'River', text: 'Breathe' });
  finish(snapshot('card_battle', { rev: 3 })); await pending; await settle();
  assert.equal(h.posts, 1); assert.equal(h.render().busy, false);
  assert.equal(h.render().activity.rev, 2);
});
test('public broadcasts are validated hints; rendered revision comes only from authenticated GET', async () => {
  const h = hookHarness(); h.mount(); await settle(); await h.render().join('ABC123', 'River');
  h.broadcast(snapshot('card_battle', { rev: 999 })); await settle();
  assert.equal(h.render().activity.rev, 2);
  h.broadcast(snapshot('card_battle', { rev: 1000, publicState: { ...states.card_battle, email: 'unsafe' } })); await settle();
  assert.equal(h.render().activity.rev, 2);
  assert.match(h.render().realtimeStatus, /Unsafe live update ignored/);
});

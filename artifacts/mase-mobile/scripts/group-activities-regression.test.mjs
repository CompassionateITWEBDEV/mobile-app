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
// Structurally JWT-shaped but NOT a signed credential. Never sent to a live API.
const binding = { actorId: 'synthetic-patient', organizationId: 'SRC-TEST-synthetic', actorType: 'patient', token: 'syntheticHeader.syntheticPayload.syntheticSignature' };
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
const approved = { badges: [{ ...home.badges[0], key: 'showed_up', points: 10, awardedAt: '2026-10-17T18:00:00.000Z' }], activityPoints: 10 };
class ApiError extends Error { constructor(message, code = 'http', status) { super(message); this.code = code; this.status = status; } }
function apiHarness({ fetch, mock = false, actor = binding } = {}) {
  const calls = []; let current = actor;
  const api = load('services/groupActivityApi.ts', {
    '@/config/env': { config: { isMockMode: mock } },
    './careApi': { bindSession: async () => { if (!current) throw new ApiError('Signed out', 'unauthenticated', 401); return current; } },
    './maseApi': { MASEApiError: ApiError, maseApi: { requestGroupActivity: async (path, init, token) => {
      calls.push({ path, init, token });
      if (fetch) return fetch(path, init);
      return path.endsWith('/badges') ? approved : path.endsWith('/group-activities') ? home : { activity: snapshot() };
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
test('MASE two-part mobile bearer is not treated as a Supabase Auth JWT', async () => {
  const h = apiHarness({ actor: { ...binding, token: 'syntheticMobilePayload.syntheticHmac' } });
  await assert.rejects(h.bindActivitySession(), (err) => err.code === 'contract-unsupported');
  await assert.rejects(h.loadActivityHome(binding));
  assert.equal(h.calls.length, 0);
  assert.match(h.activityError(new ApiError('Unsupported', 'contract-unsupported')), /token exchange or sign-in update/);
});
test('exact patient game and approved badge paths use bearer without patient selectors or awards', async () => {
  const h = apiHarness(); const result = await h.loadActivityHome(binding);
  assert.equal(result.home.badges.length, 1); assert.equal(result.badgeError, null);
  assert.deepEqual(h.calls.map((c) => c.path), ['/api/patient-portal/group-activities', '/api/patient-portal/group-activities/badges']);
  assert.equal(result.home.badges[0].key, 'showed_up');
  assert.equal(result.home.badges[0].points, 10);
  assert.equal(result.home.badges[0].awardedAt, approved.badges[0].awardedAt);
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
  const h = apiHarness({ fetch: (path) => { if (path.endsWith('/badges')) throw new ApiError('Unavailable', 'http', 503); return home; } });
  const result = await h.loadActivityHome(binding);
  assert.equal(result.home.activityPoints, 10); assert.equal(result.home.badges.length, 1); assert.ok(result.badgeError);
  const failed = apiHarness({ fetch: () => { throw new ApiError('No access', 'http', 401); } });
  await assert.rejects(failed.loadActivityHome(binding)); assert.equal(failed.calls.length, 1);
});
test('approved badge response replaces stale home awards and totals; invalid metadata is rejected', async () => {
  const h = apiHarness({ fetch: (path) => path.endsWith('/badges') ? { badges: [], activityPoints: 0 } : home });
  const result = await h.loadActivityHome(binding);
  assert.equal(result.home.badges.length, 0); assert.equal(result.home.activityPoints, 0); assert.equal(result.badgeError, null);
  for (const field of [{ points: -1 }, { key: '' }, { awardedAt: 'not-a-date' }]) {
    assert.throws(() => contract.parseApprovedBadges({ ...approved, badges: [{ ...approved.badges[0], ...field }] }));
  }
  const parsed = contract.parseApprovedBadges({ ...approved, badges: [{ ...approved.badges[0], awarded_by: 'private', counselor_note: 'private' }] });
  assert.equal('awarded_by' in parsed.badges[0], false); assert.equal('counselor_note' in parsed.badges[0], false);
});
test('401 and 403 on the approved feed fail closed without patient, chart, or cookie fallbacks', async () => {
  for (const status of [401, 403]) {
    const h = apiHarness({ fetch: (path) => { if (path.endsWith('/badges')) throw new ApiError('Private', 'unauthenticated', status); return home; } });
    await assert.rejects(h.loadActivityHome(binding));
    assert.equal(h.calls.length, 2); assert.ok(h.calls.every((c) => c.token === binding.token));
    assert.doesNotMatch(h.activityError(new ApiError('Private', 'unauthenticated', status)), /Private|cookie|mobile patient authentication/);
  }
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
  assert.ok(calls.every((c) => c.init.cache === 'no-store'));
  await assert.rejects(module.maseApi.requestGroupActivity('/api/patient-portal/group-activities/badges', { method: 'GET' }, binding.token));
  assert.equal(calls.length, 3);
  for (const [path, method] of [['/api/group-activities/host', 'POST'], ['/api/patient-portal/group-activities/../../other', 'POST'],
    ['/api/patients/synthetic-patient/activity-badges', 'GET'], ['/api/patients/other/activity-badges/award', 'POST'],
    ['/api/patient-portal/group-activities/badges', 'POST'], ['/api/patient-portal/group-activities/join', 'GET'],
    ['/api/patient-portal/group-activities/badges?patientId=other', 'GET']]) {
    await assert.rejects(module.maseApi.requestGroupActivity(path, { method }, binding.token));
  }
  assert.equal(calls.length, 3);
});
function realtimeHarness({ auth = async () => {}, configured = true } = {}) {
  const calls = [], timers = new Map(), statuses = [], messages = [], channels = [];
  const real = load('services/groupActivityRealtime.ts', {
    '@supabase/supabase-js': { createClient: (_url, _key, options) => {
      calls.push(['client', options]);
      return {
        channel: (name, options) => {
          calls.push(['channel', name, options]);
          const channel = {
            on: (type, filter, cb) => { channel.message = cb; calls.push(['on', type, filter.event]); return channel; },
            subscribe: (cb) => { channel.status = cb; return channel; },
          };
          channels.push(channel); return channel;
        },
        removeChannel: async () => { calls.push(['remove']); },
        realtime: { setAuth: async (token) => { calls.push(['auth', token]); await auth(); }, disconnect: () => { calls.push(['disconnect']); } },
      };
    } },
    '@/config/env': { config: { activityRealtimeUrl: configured ? 'https://fixture.invalid' : '', activityRealtimePublishableKey: 'synthetic-public-key' } },
  }, { setTimeout: (fn, ms) => { const id = {}; timers.set(id, { fn, ms }); return id; }, clearTimeout: (id) => timers.delete(id) });
  return { calls, channels, timers, statuses, messages,
    start: (token = binding.token) => real.subscribeActivityBroadcast('activity-1', token, (v) => messages.push(v), (s) => statuses.push(s)) };
}
test('private realtime sets patient auth before channel subscription and cleans up', async () => {
  const h = realtimeHarness(), stop = h.start(); await settle();
  assert.deepEqual(h.calls.filter((c) => c[0] === 'auth'), [['auth', binding.token]]);
  const channelCall = h.calls.find((c) => c[0] === 'channel');
  assert.equal(channelCall[1], 'group-activity:activity-1'); assert.equal(channelCall[2].config.private, true);
  assert.ok(h.calls.findIndex((c) => c[0] === 'auth') < h.calls.findIndex((c) => c[0] === 'channel'));
  assert.deepEqual(h.calls.find((c) => c[0] === 'on'), ['on', 'broadcast', 'snapshot']);
  assert.equal(h.calls[0][1].auth.persistSession, false); assert.equal(h.calls[0][1].auth.autoRefreshToken, false);
  h.channels[0].status('SUBSCRIBED'); assert.match(h.statuses.at(-1), /Private live updates connected/);
  h.channels[0].message({ payload: { rev: 2 } }); assert.equal(h.messages.length, 1);
  stop(); h.channels[0].message({ payload: { rev: 3 } }); assert.equal(h.messages.length, 1);
  assert.equal(h.calls.filter((c) => c[0] === 'remove').length, 1); assert.equal(h.timers.size, 0);
});
test('unapplied private migration falls back honestly and reconnects when realtime becomes available', async () => {
  const h = realtimeHarness(), stop = h.start(); await settle();
  h.channels[0].status('CHANNEL_ERROR');
  assert.match(h.statuses.at(-1), /unavailable.*every 2 seconds/); assert.equal(h.timers.size, 1);
  const [id, timer] = [...h.timers][0]; assert.equal(timer.ms, 30000); h.timers.delete(id); timer.fn(); await settle();
  assert.equal(h.channels.length, 2);
  h.channels[0].message({ payload: { rev: 5 } }); assert.equal(h.messages.length, 0);
  h.channels[1].status('SUBSCRIBED'); assert.match(h.statuses.at(-1), /connected/);
  h.channels[1].message({ payload: { rev: 6 } }); assert.equal(h.messages.length, 1);
  stop(); assert.equal(h.timers.size, 0);
});
test('no anonymous subscription after missing config, missing token, auth failure, or cleanup during setAuth', async () => {
  for (const [h, token] of [[realtimeHarness({ configured: false }), binding.token], [realtimeHarness(), '']]) {
    h.start(token); await settle();
    assert.equal(h.channels.length, 0);
  }
  const failed = realtimeHarness({ auth: async () => { throw Error('Private'); } });
  const stopFailed = failed.start(); await settle(); assert.equal(failed.channels.length, 0); assert.equal(failed.timers.size, 1);
  stopFailed(); assert.equal(failed.timers.size, 0);
  let finish;
  const pending = realtimeHarness({ auth: () => new Promise((r) => { finish = r; }) });
  const stop = pending.start(); stop(); finish(); await settle();
  assert.equal(pending.channels.length, 0); assert.equal(pending.timers.size, 0);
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
  let cursor = 0, focus, state, session, poll, broadcast, joins = 0, posts = 0, removed = 0, owner = binding;
  const tokens = [];
  const appState = { currentState: 'active', addEventListener: (_event, fn) => { state = fn; return { remove() {} }; } };
  const slots = [];
  const slot = (init) => { const i = cursor++; if (!(i in slots)) slots[i] = init(); return slots[i]; };
  const react = {
    useState: (initial) => { const s = slot(() => ({ value: initial })); return [s.value, (v) => { s.value = typeof v === 'function' ? v(s.value) : v; }]; },
    useRef: (initial) => slot(() => ({ current: initial })),
    useCallback: (fn, deps) => { const s = slot(() => ({ fn, deps })); if (deps.some((v, i) => v !== s.deps[i])) { s.fn = fn; s.deps = deps; } return s.fn; },
  };
  const hook = load('hooks/useGroupActivities.ts', {
    react, 'expo-router': { useFocusEffect: (fn) => { focus = fn; } },
    'react-native': { AppState: appState },
    '@/services/session': { subscribeToSession: (fn) => { session = fn; return () => {}; } },
    '@/services/groupActivityContract': contract,
    '@/services/groupActivityRealtime': { subscribeActivityBroadcast: (_id, token, fn, status) => { tokens.push(token); broadcast = fn; status('Private broadcast unavailable · polling active'); return () => { removed++; }; } },
    '@/services/groupActivityApi': {
      bindActivitySession: async () => owner, activityError: () => 'Not confirmed',
      isRetryableActivityReadError: (err) => err instanceof ApiError && (['network', 'timeout'].includes(err.code) || err.status >= 500),
      isActivityAuthorizationError: (err) => err instanceof ApiError && [401, 403].includes(err.status),
      loadActivityHome: async () => ({ home, badgeError: null }),
      getActivity: async () => get ? get() : snapshot('card_battle', { rev: 2 }),
      joinActivity: async () => { joins++; return join ? join() : snapshot(); },
      sendActivityAction: async () => { posts++; return send ? send() : snapshot('card_battle', { rev: 3 }); },
    },
  }, { setInterval: (fn) => { poll = fn; return 1; }, clearInterval() {} });
  const render = () => { cursor = 0; return hook.useGroupActivities(); };
  render();
  return { render, mount: () => focus(), state: (v) => { appState.currentState = v; state(v); },
    logout: () => session(false), session: (next) => { owner = next; session(true); }, poll: () => poll(), tokens,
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
test('private broadcasts are validated hints; rendered revision comes only from authenticated GET', async () => {
  const h = hookHarness(); h.mount(); await settle(); await h.render().join('ABC123', 'River');
  h.broadcast(snapshot('card_battle', { rev: 999 })); await settle();
  assert.equal(h.render().activity.rev, 2);
  h.broadcast(snapshot('card_battle', { rev: 1000, publicState: { ...states.card_battle, email: 'unsafe' } })); await settle();
  assert.equal(h.render().activity.rev, 2);
  assert.match(h.render().realtimeStatus, /Unsafe live update ignored/);
});
test('two-second fallback polls while private realtime is unavailable and after transient GET failure', async () => {
  let reads = 0;
  const h = hookHarness({ get: () => { if (++reads === 1) throw new ApiError('Offline', 'network'); return snapshot('card_battle', { rev: 4 }); } });
  h.mount(); await settle(); await h.render().join('ABC123', 'River');
  h.poll(); await settle(); assert.equal(h.render().activity.rev, 1); assert.match(h.render().realtimeStatus, /retrying every 2 seconds/);
  h.poll(); await settle(); assert.equal(h.render().activity.rev, 4); assert.equal(h.render().error, null);
  assert.equal(h.posts, 0); assert.equal(h.joins, 1);
  assert.match(readFileSync(resolve(root, 'hooks/useGroupActivities.ts'), 'utf8'), /}, 2000\)/);
});
test('rejected patient access clears game data and removes private channel without replaying a mutation', async () => {
  for (const status of [401, 403]) {
    const h = hookHarness({ get: () => { throw new ApiError('Denied', 'unauthenticated', status); } });
    h.mount(); await settle(); await h.render().join('ABC123', 'River');
    h.poll(); await settle(); assert.equal(h.render().activity, null); assert.equal(h.render().home, null); assert.ok(h.removed);
    h.poll(); await settle(); assert.equal(h.posts, 0); assert.equal(h.joins, 1);
  }
});
test('rotating patient tokens reauthorize private realtime; another patient cannot inherit the activity', async () => {
  const h = hookHarness(); h.mount(); await settle(); await h.render().join('ABC123', 'River');
  assert.equal(h.tokens.at(-1), binding.token);
  const rotated = 'syntheticHeader.rotatedPayload.syntheticSignature';
  h.session({ ...binding, token: rotated }); assert.equal(h.render().activity, null);
  await settle(); assert.equal(h.tokens.at(-1), rotated); assert.ok(h.render().activity);
  h.session({ ...binding, actorId: 'different-synthetic-patient', token: 'syntheticHeader.anotherPayload.syntheticSignature' }); await settle();
  assert.equal(h.render().activity, null); assert.equal(h.tokens.at(-1), rotated); assert.equal(h.joins, 1);
});

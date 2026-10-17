import { date, flag, record, rows, text } from './careContract';
import { ACTIVITY_TITLES, type ActivityBadge, type ApprovedActivityBadge, type ActivityHome, type ActivityState, type ActivityStatus, type ActivityType, type ParticipantAction, type PublicActivitySnapshot } from '@/types/groupActivities';

const PHI_TEXT = /(\b\d{3}-\d{2}-\d{4}\b)|(\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b)|([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})|(\b\d{4}-\d{2}-\d{2}\b)/i;
const FORBIDDEN_KEY = /^(patient_?id|patientid|first_?name|lastname|last_?name|full_?name|dob|date_?of_?birth|ssn|social_?security|mrn|email|phone|address|diagnosis|rank|place|leaderboard|individual_?scores?|attendees|organization_?id|actor_?id)$/i;
export function assertPublicSafe(value: unknown, depth = 0): void {
  if (depth > 14) throw Error('Unsafe activity data.');
  if (typeof value === 'string' && PHI_TEXT.test(value)) throw Error('Activity content contains an identifier.');
  if (value && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) {
      if (FORBIDDEN_KEY.test(key)) throw Error('Activity data is not nickname-only.');
      assertPublicSafe(entry, depth + 1);
    }
  }
}
export function nickname(value: unknown): string {
  const result = text(value).trim().replace(/\s+/g, ' ');
  if (!/^[A-Za-z][A-Za-z0-9 _-]{1,17}$/.test(result) || /patient|mrn|ssn/i.test(result)) throw Error('Choose a 2–18 character nickname, not your real name or an identifier.');
  assertPublicSafe(result);
  return result;
}
export function activityText(value: unknown, max = 140): string {
  const result = text(value).trim().replace(/\s+/g, ' ');
  if (result.length > max) throw Error(`Keep responses under ${max} characters.`);
  assertPublicSafe(result);
  return result;
}
const id = (value: unknown) => { const result = text(value); if (!/^[A-Za-z0-9_-]{1,80}$/.test(result)) throw Error('Invalid activity identifier.'); return result; };
const num = (value: unknown) => { if (typeof value !== 'number' || !Number.isFinite(value)) throw Error('Invalid activity number.'); return value; };
const integer = (value: unknown) => { const result = num(value); if (!Number.isSafeInteger(result) || result < 0) throw Error('Invalid activity count.'); return result; };
const list = (value: unknown) => { const result = rows(value); if (result.length > 1000) throw Error('Activity list too large.'); return result; };
const strings = (value: unknown) => list(value).map((v) => activityText(v, 500));
const nullableId = (value: unknown) => value === null ? null : id(value);
const type = (value: unknown): ActivityType => {
  if (typeof value !== 'string' || !Object.hasOwn(ACTIVITY_TITLES, value)) throw Error('Unsupported group activity.');
  return value as ActivityType;
};
const status = (value: unknown): ActivityStatus => {
  if (!['lobby', 'in_progress', 'review', 'closed'].includes(String(value))) throw Error('Invalid activity status.');
  return value as ActivityStatus;
};
const mode = (value: unknown): 'in_person' | 'telehealth' => {
  if (value !== 'in_person' && value !== 'telehealth') throw Error('Invalid activity mode.');
  return value;
};
export function parseActivityState(value: unknown): ActivityState {
  assertPublicSafe(value);
  const r = record(value);
  const nicknames = list(r.nicknames).map(nickname);
  switch (type(r.kind)) {
    case 'jeopardy': return { kind: 'jeopardy', nicknames, activeClueId: nullableId(r.activeClueId),
      categories: list(r.categories).map((v) => { const c = record(v); return { id: id(c.id), title: activityText(c.title, 500), tone: text(c.tone),
        clues: list(c.clues).map((v) => { const c = record(v); return { id: id(c.id), value: num(c.value), prompt: activityText(c.prompt, 2000), revealed: flag(c.revealed),
          ...(c.awardedTeamId === undefined ? {} : { awardedTeamId: id(c.awardedTeamId) }) }; }) }; }),
      teams: list(r.teams).map((v) => { const t = record(v); return { id: id(t.id), name: activityText(t.name, 80), score: num(t.score), members: list(t.members).map(nickname) }; }) };
    case 'card_battle': return { kind: 'card_battle', nicknames, index: integer(r.index), groupPoints: num(r.groupPoints), votesLocked: flag(r.votesLocked),
      cards: list(r.cards).map((v) => { const c = record(v); return { id: id(c.id), scenario: activityText(c.scenario, 2000) }; }),
      pitches: list(r.pitches).map((v) => { const p = record(v); return { nickname: nickname(p.nickname), text: activityText(p.text) }; }),
      votes: list(r.votes).map((v) => { const p = record(v); return { nickname: nickname(p.nickname), pitchNickname: nickname(p.pitchNickname) }; }) };
    case 'values_auction': return { kind: 'values_auction', nicknames, purse: num(r.purse), activeLotId: nullableId(r.activeLotId),
      spent: Object.fromEntries(Object.entries(record(r.spent)).map(([k, v]) => [nickname(k), num(v)])),
      lots: list(r.lots).map((v) => { const l = record(v); const b = l.highBid === null ? null : record(l.highBid); return {
        id: id(l.id), title: activityText(l.title, 500), detail: activityText(l.detail, 2000), closed: flag(l.closed),
        highBid: b && { nickname: nickname(b.nickname), amount: num(b.amount) } }; }) };
    case 'two_truths': return { kind: 'two_truths', nicknames, focusNickname: r.focusNickname === null ? null : nickname(r.focusNickname),
      submissions: list(r.submissions).map((v) => { const s = record(v); const statements = strings(s.statements);
        if (statements.length !== 3 || ![0, 1, 2].includes(num(s.goalIndex))) throw Error('Invalid statements.');
        return { nickname: nickname(s.nickname), statements: statements as [string, string, string], goalIndex: s.goalIndex as 0 | 1 | 2, revealed: flag(s.revealed) }; }),
      guesses: list(r.guesses).map((v) => { const g = record(v); const guessedIndex = num(g.guessedIndex); if (![0, 1, 2].includes(guessedIndex)) throw Error('Invalid guess.');
        return { guesser: nickname(g.guesser), guessedIndex }; }) };
    case 'streak_board': return { kind: 'streak_board', nicknames, groupPoints: num(r.groupPoints), checkedIn: list(r.checkedIn).map(nickname),
      goals: list(r.goals).map((v) => { const g = record(v); return { id: id(g.id), label: activityText(g.label, 500), points: num(g.points), completed: flag(g.completed) }; }) };
  }
}
export function parseActivity(value: unknown): PublicActivitySnapshot {
  const r = record(value);
  const publicState = parseActivityState(r.publicState);
  if (type(r.activityType) !== publicState.kind) throw Error('Activity type mismatch.');
  return { activityId: id(r.activityId), activityType: type(r.activityType), publicState, status: status(r.status), mode: mode(r.mode),
    joinCode: id(r.joinCode), rev: integer(r.rev), updatedAt: date(r.updatedAt), yourNickname: r.yourNickname == null ? null : nickname(r.yourNickname) };
}
export function parseBadges(value: unknown): ActivityBadge[] {
  return list(value).map((v) => { const b = record(v);
    return { id: id(b.id), label: activityText(b.label, 120), sub: activityText(b.sub, 200), accent: activityText(b.accent, 40) };
  });
}
export function parseActivityHome(value: unknown): ActivityHome {
  const r = record(value);
  return { activityPoints: num(r.activityPoints), badges: parseBadges(r.badges), activities: list(r.activities).map((v) => {
    const a = record(v); const activityType = type(a.activityType);
    return { activityId: id(a.activityId), activityType, title: ACTIVITY_TITLES[activityType], status: status(a.status), joinCode: id(a.joinCode), mode: mode(a.mode) };
  }) };
}
export function parseApprovedBadges(value: unknown): { badges: ApprovedActivityBadge[]; activityPoints: number } {
  const r = record(value);
  return {
    activityPoints: integer(r.activityPoints),
    badges: list(r.badges).map((v) => {
      const b = record(v);
      return { ...parseBadges([b])[0], key: id(b.key), points: integer(b.points), awardedAt: date(b.awardedAt) };
    }),
  };
}
// Accept only the EMR session link; never fetch a pasted URL or trust its host.
export function parseJoinInput(value: string): { joinCode: string } | { activityId: string } {
  const input = value.trim();
  if (/^[A-Za-z0-9]{4,16}$/.test(input)) return { joinCode: input.toUpperCase() };
  let url: URL;
  try { url = new URL(input); } catch { throw Error('Enter a join code or a MASE session link.'); }
  if (url.protocol !== 'https:' || url.hostname !== 'mase-emr.com' || url.port || url.username || url.password ||
      url.pathname.replace(/\/$/, '') !== '/patient-portal/group-activity') throw Error('Use the group activity link from mase-emr.com.');
  if (url.searchParams.has('demo')) throw Error('Preview links cannot be used in live mode.');
  const code = url.searchParams.get('joinCode') ?? url.searchParams.get('code');
  if (code && /^[A-Za-z0-9]{4,16}$/.test(code)) return { joinCode: code.toUpperCase() };
  return { activityId: id(url.searchParams.get('activity')) };
}
export function participantAction(value: ParticipantAction, current: PublicActivitySnapshot): ParticipantAction {
  if (current.status !== 'in_progress' || !current.yourNickname) throw Error('Wait for your counselor to start the activity.');
  const name = nickname(current.yourNickname);
  const a = record(value);
  switch (a.type) {
    case 'card_pitch':
      if (current.publicState.kind !== 'card_battle' || current.publicState.votesLocked) break;
      return { type: 'card_pitch', nickname: name, text: activityText(a.text) };
    case 'card_vote':
      if (current.publicState.kind !== 'card_battle' || current.publicState.votesLocked) break;
      return { type: 'card_vote', nickname: name, pitchNickname: nickname(a.pitchNickname) };
    case 'auction_bid': {
      if (current.publicState.kind !== 'values_auction') break;
      const amount = integer(a.amount);
      const state = current.publicState;
      const lot = state.lots.find((l) => l.id === state.activeLotId);
      if (!lot || lot.closed || amount < 1 || amount > current.publicState.purse - (current.publicState.spent[name] ?? 0)) break;
      return { type: 'auction_bid', nickname: name, amount };
    }
    case 'truths_submit': {
      if (current.publicState.kind !== 'two_truths') break;
      const statements = list(a.statements).map((v) => activityText(v, 100));
      const goalIndex = num(a.goalIndex);
      if (statements.length !== 3 || ![0, 1, 2].includes(goalIndex)) break;
      return { type: 'truths_submit', nickname: name, statements: statements as [string, string, string], goalIndex: goalIndex as 0 | 1 | 2 };
    }
    case 'truths_guess':
      if (current.publicState.kind !== 'two_truths' || ![0, 1, 2].includes(num(a.guessedIndex))) break;
      return { type: 'truths_guess', guesser: name, guessedIndex: a.guessedIndex as number };
    case 'streak_check_in':
      if (current.publicState.kind !== 'streak_board' || current.publicState.checkedIn.includes(name)) break;
      return { type: 'streak_check_in', nickname: name };
  }
  throw Error('That move is not available. Refresh the activity.');
}
export function applyBroadcast(current: PublicActivitySnapshot, payload: unknown): PublicActivitySnapshot {
  const p = record(payload);
  const rev = integer(p.rev);
  if (p.activityId !== current.activityId || rev < current.rev ||
      (rev === current.rev && Date.parse(date(p.updatedAt)) <= Date.parse(current.updatedAt))) return current;
  return parseActivity({ ...current, status: p.status, rev: p.rev, updatedAt: p.updatedAt, publicState: p.publicState });
}

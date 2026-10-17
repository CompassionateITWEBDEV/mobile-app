// Participant contracts mirrored from the authoritative EMR group-activities/types.ts.
export type ActivityType = 'jeopardy' | 'card_battle' | 'values_auction' | 'two_truths' | 'streak_board';
export type ActivityStatus = 'lobby' | 'in_progress' | 'review' | 'closed';
export type ActivityState =
  | { kind: 'jeopardy'; categories: { id: string; title: string; tone: string; clues: { id: string; value: number; prompt: string; revealed: boolean; awardedTeamId?: string }[] }[];
      activeClueId: string | null; teams: { id: string; name: string; score: number; members: string[] }[]; nicknames: string[] }
  | { kind: 'card_battle'; cards: { id: string; scenario: string }[]; index: number; pitches: { nickname: string; text: string }[];
      votes: { nickname: string; pitchNickname: string }[]; votesLocked: boolean; groupPoints: number; nicknames: string[] }
  | { kind: 'values_auction'; purse: number; lots: { id: string; title: string; detail: string; highBid: { nickname: string; amount: number } | null; closed: boolean }[];
      activeLotId: string | null; spent: Record<string, number>; nicknames: string[] }
  | { kind: 'two_truths'; submissions: { nickname: string; statements: [string, string, string]; goalIndex: 0 | 1 | 2; revealed: boolean }[];
      focusNickname: string | null; guesses: { guesser: string; guessedIndex: number }[]; nicknames: string[] }
  | { kind: 'streak_board'; groupPoints: number; goals: { id: string; label: string; points: number; completed: boolean }[]; checkedIn: string[]; nicknames: string[] };
export interface PublicActivitySnapshot {
  activityId: string; activityType: ActivityType; status: ActivityStatus; joinCode: string;
  mode: 'telehealth' | 'in_person'; rev: number; updatedAt: string;
  publicState: ActivityState; yourNickname: string | null;
}
export type ParticipantAction =
  | { type: 'card_pitch'; nickname: string; text: string }
  | { type: 'card_vote'; nickname: string; pitchNickname: string }
  | { type: 'auction_bid'; nickname: string; amount: number }
  | { type: 'truths_submit'; nickname: string; statements: [string, string, string]; goalIndex: 0 | 1 | 2 }
  | { type: 'truths_guess'; guesser: string; guessedIndex: number }
  | { type: 'streak_check_in'; nickname: string };
export interface ActivityListing {
  activityId: string; activityType: ActivityType; title: string; status: ActivityStatus; joinCode: string; mode: 'telehealth' | 'in_person';
}
export interface ActivityBadge { id: string; label: string; sub: string; accent: string }
export interface ApprovedActivityBadge extends ActivityBadge { key: string; points: number; awardedAt: string }
export interface ActivityHome { activities: ActivityListing[]; badges: (ActivityBadge | ApprovedActivityBadge)[]; activityPoints: number }
export const ACTIVITY_TITLES: Record<ActivityType, string> = {
  jeopardy: 'Recovery Jeopardy', card_battle: 'Coping Skills Card Battle', values_auction: 'Values Auction',
  two_truths: 'Two Truths and a Goal', streak_board: 'Group Streak Board',
};

import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ActionButton, NoticeCard } from '@/components/mase-ui';
import { useColors } from '@/hooks/useColors';
import type { ActivityState, ParticipantAction, PublicActivitySnapshot } from '@/types/groupActivities';

type Props = { activity: PublicActivitySnapshot; busy: boolean; onAction: (action: ParticipantAction) => void };
type Colors = ReturnType<typeof useColors>;

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={[s.section, { backgroundColor: c.card, borderColor: c.border }]}>
      <Text style={[s.sectionTitle, { color: c.foreground }]}>{title}</Text>
      {hint ? <Text style={[s.hint, { color: c.mutedForeground }]}>{hint}</Text> : null}
      <View style={s.sectionBody}>{children}</View>
    </View>
  );
}

function Choice({ label, selected, onPress, disabled }: { label: string; selected: boolean; onPress: () => void; disabled?: boolean }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => { void Haptics.selectionAsync().catch(() => undefined); onPress(); }}
      style={({ pressed }) => [
        s.choice,
        { borderColor: selected ? c.primary : c.border, backgroundColor: selected ? c.accent : c.background, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 },
      ]}
    >
      <Feather name={selected ? 'check-circle' : 'circle'} size={18} color={selected ? c.primary : c.mutedForeground} />
      <Text style={[s.choiceText, { color: c.foreground }]}>{label}</Text>
    </Pressable>
  );
}

function Field({ value, onChange, placeholder, max, label }: { value: string; onChange: (v: string) => void; placeholder: string; max: number; label: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 4 }}>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={(t) => onChange(t.slice(0, max))}
        placeholder={placeholder}
        placeholderTextColor={c.mutedForeground}
        maxLength={max}
        multiline
        style={[s.input, { color: c.foreground, borderColor: c.input, backgroundColor: c.background }]}
      />
      <Text style={[s.counter, { color: c.mutedForeground }]}>{value.length}/{max}</Text>
    </View>
  );
}

function Row({ left, right, highlight, c }: { left: string; right?: string; highlight?: boolean; c: Colors }) {
  return (
    <View style={[s.row, { borderColor: c.border, backgroundColor: highlight ? c.secondary : 'transparent' }]}>
      <Text style={[s.rowLeft, { color: c.foreground }]}>{left}</Text>
      {right ? <Text style={[s.rowRight, { color: c.primary }]}>{right}</Text> : null}
    </View>
  );
}

function Jeopardy({ state, c }: { state: Extract<ActivityState, { kind: 'jeopardy' }>; c: Colors }) {
  const active = state.categories.flatMap((cat) => cat.clues.map((cl) => ({ ...cl, cat: cat.title }))).find((cl) => cl.id === state.activeClueId);
  return (
    <>
      <NoticeCard icon="eye" title="Watch and talk it through" body="Your counselor picks clues, reveals them, and awards points. Answer out loud with your team." />
      {active ? (
        <View style={[s.spotlight, { backgroundColor: c.navy }]}>
          <Text style={[s.spotEyebrow, { color: c.accent }]}>{active.cat} · {active.value}</Text>
          <Text style={s.spotText}>{active.prompt}</Text>
        </View>
      ) : null}
      <Section title="Team scores">
        {state.teams.map((t) => (
          <View key={t.id} style={{ gap: 2 }}>
            <Row c={c} left={t.name} right={`${t.score}`} />
            {t.members.length ? <Text style={[s.hint, { color: c.mutedForeground, paddingHorizontal: 10 }]}>{t.members.join(', ')}</Text> : null}
          </View>
        ))}
        {!state.teams.length ? <Text style={[s.hint, { color: c.mutedForeground }]}>Teams have not been set yet.</Text> : null}
      </Section>
      {state.categories.map((cat) => (
        <Section key={cat.id} title={cat.title}>
          <View style={s.clueGrid}>
            {cat.clues.map((cl) => {
              const isActive = cl.id === state.activeClueId;
              const team = state.teams.find((t) => t.id === cl.awardedTeamId);
              return (
                <View key={cl.id} style={[s.clue, { borderColor: isActive ? c.coral : c.border, backgroundColor: cl.revealed ? c.muted : c.secondary }]}>
                  <Text style={[s.clueValue, { color: cl.revealed ? c.mutedForeground : c.secondaryForeground }]}>{cl.value}</Text>
                  {cl.revealed ? <Text style={[s.hint, { color: c.foreground }]}>{cl.prompt}</Text> : null}
                  {team ? <Text style={[s.small, { color: c.success }]}>{team.name}</Text> : null}
                </View>
              );
            })}
          </View>
        </Section>
      ))}
    </>
  );
}

function CardBattle({ state, me, can, onAction, c }: { state: Extract<ActivityState, { kind: 'card_battle' }>; me: string | null; can: boolean; onAction: Props['onAction']; c: Colors }) {
  const [text, setText] = useState('');
  const card = state.cards[state.index];
  const myPitch = state.pitches.find((p) => p.nickname === me);
  const myVote = state.votes.find((v) => v.nickname === me);
  return (
    <>
      <View style={[s.spotlight, { backgroundColor: c.navy }]}>
        <Text style={[s.spotEyebrow, { color: c.accent }]}>Card {state.index + 1} of {state.cards.length} · Group points {state.groupPoints}</Text>
        <Text style={s.spotText}>{card?.scenario ?? 'Waiting for the next card.'}</Text>
      </View>
      <Section title="Your coping pitch" hint="One skill, 140 characters. No names or personal details.">
        {myPitch ? <Text style={[s.body, { color: c.foreground }]}>{myPitch.text}</Text> : null}
        <Field label="Coping pitch" value={text} onChange={setText} placeholder="Try box breathing, then text a support person" max={140} />
        <ActionButton label={myPitch ? 'Update pitch' : 'Send pitch'} icon="send" disabled={!can || !me || !text.trim() || state.votesLocked} onPress={() => me && onAction({ type: 'card_pitch', nickname: me, text: text.trim() })} />
      </Section>
      <Section title="Pitches" hint={state.votesLocked ? 'Voting is locked.' : 'Vote for the pitch you would actually use.'}>
        {state.pitches.length === 0 ? <Text style={[s.hint, { color: c.mutedForeground }]}>No pitches yet.</Text> : null}
        {state.pitches.map((p) => {
          const count = state.votes.filter((v) => v.pitchNickname === p.nickname).length;
          return (
            <View key={p.nickname} style={{ gap: 6 }}>
              <Row c={c} left={`${p.nickname}: ${p.text}`} right={`${count}`} highlight={myVote?.pitchNickname === p.nickname} />
              {!state.votesLocked && p.nickname !== me ? (
                <Choice label={`Vote for ${p.nickname}`} selected={myVote?.pitchNickname === p.nickname} disabled={!can || !me}
                  onPress={() => me && onAction({ type: 'card_vote', nickname: me, pitchNickname: p.nickname })} />
              ) : null}
            </View>
          );
        })}
      </Section>
    </>
  );
}

function Auction({ state, me, can, onAction, c }: { state: Extract<ActivityState, { kind: 'values_auction' }>; me: string | null; can: boolean; onAction: Props['onAction']; c: Colors }) {
  const [bid, setBid] = useState('');
  const remaining = state.purse - (me ? state.spent[me] ?? 0 : 0);
  const lot = state.lots.find((l) => l.id === state.activeLotId);
  const n = Number(bid);
  const valid = /^\d+$/.test(bid) && n >= 1 && n <= remaining;
  return (
    <>
      <View style={[s.spotlight, { backgroundColor: c.navy }]}>
        <Text style={[s.spotEyebrow, { color: c.accent }]}>Your remaining purse · {remaining}</Text>
        <Text style={s.spotText}>{lot ? lot.title : 'Waiting for the counselor to open a lot.'}</Text>
        {lot ? <Text style={[s.body, { color: c.accent }]}>{lot.detail}</Text> : null}
        {lot?.highBid ? <Text style={[s.body, { color: '#f5faf9' }]}>Current offer {lot.highBid.amount} by {lot.highBid.nickname}</Text> : null}
      </View>
      {lot && !lot.closed ? (
        <Section title="Place a bid" hint={`Whole numbers from 1 to ${remaining}.`}>
          <TextInput accessibilityLabel="Bid amount" value={bid} onChangeText={(t) => setBid(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder="Amount" placeholderTextColor={c.mutedForeground}
            style={[s.input, s.bidInput, { color: c.foreground, borderColor: c.input, backgroundColor: c.background }]} />
          <ActionButton label="Bid" icon="trending-up" disabled={!can || !me || !valid} onPress={() => me && valid && onAction({ type: 'auction_bid', nickname: me, amount: n })} />
        </Section>
      ) : null}
      <Section title="Lots">
        {state.lots.map((l) => (
          <Row key={l.id} c={c} highlight={l.id === state.activeLotId} left={`${l.title}${l.closed ? ' · closed' : ''}`} right={l.highBid ? `${l.highBid.amount} · ${l.highBid.nickname}` : 'No offers'} />
        ))}
      </Section>
    </>
  );
}

function TwoTruths({ state, me, can, onAction, c }: { state: Extract<ActivityState, { kind: 'two_truths' }>; me: string | null; can: boolean; onAction: Props['onAction']; c: Colors }) {
  const [st, setSt] = useState<[string, string, string]>(['', '', '']);
  const [goal, setGoal] = useState<0 | 1 | 2 | null>(null);
  const mine = state.submissions.find((x) => x.nickname === me);
  const focus = state.submissions.find((x) => x.nickname === state.focusNickname);
  const myGuess = state.guesses.find((g) => g.guesser === me);
  const canGuess = !!focus && focus.nickname !== me && !focus.revealed;
  return (
    <>
      {focus ? (
        <Section title={`${focus.nickname}'s statements`} hint={focus.revealed ? 'Goal revealed.' : canGuess ? 'Which one is the goal?' : 'Others are guessing.'}>
          {focus.statements.map((t, i) => (
            canGuess ? (
              <Choice key={i} label={t} selected={myGuess?.guessedIndex === i} disabled={!can || !me}
                onPress={() => me && onAction({ type: 'truths_guess', guesser: me, guessedIndex: i })} />
            ) : (
              <Row key={i} c={c} left={t} right={focus.revealed && focus.goalIndex === i ? 'Goal' : undefined} highlight={focus.revealed && focus.goalIndex === i} />
            )
          ))}
          <Text style={[s.small, { color: c.mutedForeground }]}>{state.guesses.length} guesses in</Text>
        </Section>
      ) : null}
      <Section title={mine ? 'Your statements are in' : 'Write two truths and a goal'} hint="Keep it short and general. Pick which line is your goal.">
        {mine ? mine.statements.map((t, i) => <Row key={i} c={c} left={t} right={mine.goalIndex === i ? 'Your goal' : undefined} />) : (
          <>
            {st.map((v, i) => (
              <View key={i} style={{ gap: 6 }}>
                <Field label={`Statement ${i + 1}`} value={v} max={100} placeholder={`Statement ${i + 1}`} onChange={(t) => setSt((p) => { const n = [...p] as [string, string, string]; n[i] = t; return n; })} />
                <Choice label={`Statement ${i + 1} is my goal`} selected={goal === i} onPress={() => setGoal(i as 0 | 1 | 2)} />
              </View>
            ))}
            <ActionButton label="Submit statements" icon="check" disabled={!can || !me || goal === null || st.some((x) => !x.trim())}
              onPress={() => me && goal !== null && onAction({ type: 'truths_submit', nickname: me, statements: [st[0].trim(), st[1].trim(), st[2].trim()], goalIndex: goal })} />
          </>
        )}
      </Section>
      <Section title="Players">
        {state.nicknames.map((nk) => {
          const sub = state.submissions.find((x) => x.nickname === nk);
          return <Row key={nk} c={c} left={nk} right={sub ? (sub.revealed ? 'Revealed' : 'Ready') : 'Writing'} highlight={nk === state.focusNickname} />;
        })}
      </Section>
    </>
  );
}

function Streak({ state, me, can, onAction, c }: { state: Extract<ActivityState, { kind: 'streak_board' }>; me: string | null; can: boolean; onAction: Props['onAction']; c: Colors }) {
  const done = state.goals.filter((g) => g.completed).length;
  const checked = !!me && state.checkedIn.includes(me);
  return (
    <>
      <View style={[s.spotlight, { backgroundColor: c.navy }]}>
        <Text style={[s.spotEyebrow, { color: c.accent }]}>Group progress</Text>
        <Text style={s.spotText}>{state.groupPoints} points · {done} of {state.goals.length} goals</Text>
        <View style={[s.track, { backgroundColor: '#ffffff22' }]}>
          <View style={[s.fill, { backgroundColor: c.accent, width: `${state.goals.length ? (done / state.goals.length) * 100 : 0}%` }]} />
        </View>
      </View>
      <ActionButton label={checked ? 'Checked in' : 'Check in'} icon="user-check" disabled={!can || !me || checked} onPress={() => me && onAction({ type: 'streak_check_in', nickname: me })} />
      <Section title="Group goals">
        {state.goals.map((g) => <Row key={g.id} c={c} left={`${g.completed ? 'Done · ' : ''}${g.label}`} right={`${g.points}`} highlight={g.completed} />)}
      </Section>
      <Section title={`Checked in · ${state.checkedIn.length} of ${state.nicknames.length}`}>
        <Text style={[s.body, { color: c.foreground }]}>{state.checkedIn.join(', ') || 'Nobody yet.'}</Text>
      </Section>
    </>
  );
}

export function GroupActivityBoard({ activity, busy, onAction }: Props) {
  const c = useColors();
  const me = activity.yourNickname;
  const can = activity.status === 'in_progress' && !!me && !busy;
  const st = activity.publicState;
  return (
    <View style={{ gap: 14 }}>
      {activity.status !== 'in_progress' ? (
        <NoticeCard icon="clock" tone="warning" title={activity.status === 'lobby' ? 'Waiting for your counselor' : activity.status === 'closed' ? 'Activity closed' : 'Counselor review'}
          body={activity.status === 'closed' ? 'This activity has ended. Badges appear only after counselor approval.' : 'Your counselor controls when moves are available.'} />
      ) : null}
      {st.kind === 'jeopardy' ? <Jeopardy state={st} c={c} /> : null}
      {st.kind === 'card_battle' ? <CardBattle key={st.index} state={st} me={me} can={can} onAction={onAction} c={c} /> : null}
      {st.kind === 'values_auction' ? <Auction state={st} me={me} can={can} onAction={onAction} c={c} /> : null}
      {st.kind === 'two_truths' ? <TwoTruths state={st} me={me} can={can} onAction={onAction} c={c} /> : null}
      {st.kind === 'streak_board' ? <Streak state={st} me={me} can={can} onAction={onAction} c={c} /> : null}
    </View>
  );
}

const s = StyleSheet.create({
  section: { borderWidth: 1, borderRadius: 20, padding: 16, gap: 4 },
  sectionTitle: { fontSize: 16, fontFamily: 'Inter_700Bold' },
  sectionBody: { gap: 10, marginTop: 8 },
  hint: { fontSize: 13, lineHeight: 18, fontFamily: 'Inter_400Regular' },
  body: { fontSize: 15, lineHeight: 21, fontFamily: 'Inter_500Medium' },
  small: { fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  choice: { minHeight: 48, borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  choiceText: { flex: 1, fontSize: 15, lineHeight: 20, fontFamily: 'Inter_500Medium' },
  input: { minHeight: 52, borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, fontFamily: 'Inter_400Regular', textAlignVertical: 'top' },
  bidInput: { fontSize: 22, fontFamily: 'Inter_700Bold' },
  counter: { fontSize: 11, alignSelf: 'flex-end', fontFamily: 'Inter_500Medium' },
  row: { minHeight: 44, borderBottomWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowLeft: { flex: 1, fontSize: 14, lineHeight: 20, fontFamily: 'Inter_500Medium' },
  rowRight: { fontSize: 14, fontFamily: 'Inter_700Bold' },
  spotlight: { borderRadius: 22, padding: 18, gap: 8 },
  spotEyebrow: { fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', fontFamily: 'Inter_700Bold' },
  spotText: { color: '#f5faf9', fontSize: 20, lineHeight: 27, fontFamily: 'Inter_700Bold' },
  clueGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  clue: { minWidth: 92, flexGrow: 1, flexBasis: '45%', borderWidth: 1.5, borderRadius: 14, padding: 10, gap: 4 },
  clueValue: { fontSize: 18, fontFamily: 'Inter_700Bold' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
});

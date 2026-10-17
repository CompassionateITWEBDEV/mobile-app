import { Feather } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { CareBackButton } from '@/components/care-back-button';
import { GroupActivityBoard } from '@/components/group-activity-board';
import { ActionButton, NoticeCard, ScreenHeader, ScreenShell, StatusPill } from '@/components/mase-ui';
import { useColors } from '@/hooks/useColors';
import { useGroupActivities } from '@/hooks/useGroupActivities';
import { ACTIVITY_TITLES } from '@/types/groupActivities';

const STATUS_LABEL = { lobby: 'Lobby', in_progress: 'Live', review: 'Review', closed: 'Closed' } as const;

export default function GroupActivitiesScreen({ initialInput }: { initialInput?: string }) {
  const c = useColors();
  const g = useGroupActivities();
  const [code, setCode] = useState(initialInput ?? '');
  const [nickname, setNickname] = useState('');

  const header = <ScreenHeader eyebrow="Group therapy" title={g.activity ? ACTIVITY_TITLES[g.activity.activityType] : 'Group activities'} subtitle="Nickname only. Never type real names or health details." action={<CareBackButton />} />;

  if (g.activity) {
    const a = g.activity;
    return (
      <ScreenShell contentStyle={{ gap: 14 }}>
        {header}
        <View style={[st.statusBar, { backgroundColor: c.card, borderColor: c.border }]}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[st.label, { color: c.mutedForeground }]}>You are</Text>
            <Text style={[st.nick, { color: c.foreground }]}>{a.yourNickname ?? 'Not joined'}</Text>
          </View>
          <View style={{ flex: 1, alignItems: 'flex-end', gap: 6 }}>
            <StatusPill label={STATUS_LABEL[a.status]} tone={a.status === 'in_progress' ? 'success' : a.status === 'closed' ? 'danger' : 'warning'} />
            <Text style={[st.meta, { color: c.mutedForeground }]}>{a.mode === 'telehealth' ? 'Telehealth' : 'In person'} · {g.realtimeStatus}</Text>
          </View>
        </View>
        {a.mode === 'telehealth' ? <NoticeCard icon="video" title="Video stays in your telehealth visit" body="This screen is only the activity. Keep your visit open for audio and video." /> : null}
        {g.error ? <NoticeCard icon="alert-triangle" tone="warning" title="That did not go through" body={g.error} /> : null}
        <GroupActivityBoard key={a.activityId} activity={a} busy={g.busy || g.loading} onAction={(action) => { void g.send(action); }} />
        <ActionButton label="Refresh activity" icon="refresh-cw" variant="outline" disabled={g.busy || g.loading} onPress={() => void g.refresh()} />
        <ActionButton label="Leave activity" icon="log-out" variant="outline" disabled={g.busy} onPress={g.leave} />
      </ScreenShell>
    );
  }

  if (g.loading && !g.home) {
    return (
      <ScreenShell contentStyle={{ gap: 12 }}>
        {header}
        {[0, 1, 2].map((i) => <View key={i} style={[st.skeleton, { backgroundColor: c.muted }]} />)}
      </ScreenShell>
    );
  }

  const activities = g.home?.activities ?? [];
  const badges = g.home?.badges ?? [];
  const canJoin = !!code.trim() && !!nickname.trim() && !g.busy;

  return (
    <ScreenShell contentStyle={{ gap: 14 }}>
      {header}
      <NoticeCard icon="shield" title="Privacy reminder" body="Pick a fun nickname. Do not use your real name, initials, or any health information." />
      {g.error ? (
        <View style={{ gap: 8 }}>
          <NoticeCard icon="alert-triangle" tone="warning" title="Group activities unavailable" body={g.error} />
          <ActionButton label="Try again" icon="refresh-cw" variant="secondary" onPress={() => { void g.refresh(); }} />
        </View>
      ) : null}

      <View style={[st.card, { backgroundColor: c.card, borderColor: c.border }]}>
        <Text style={[st.cardTitle, { color: c.foreground }]}>Join with a code</Text>
        <Text style={[st.label, { color: c.mutedForeground }]}>Code or group activity link</Text>
        <TextInput accessibilityLabel="Join code or link" testID="group-join-code" value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} editable={!g.busy} maxLength={500}
          placeholder="ABC123" placeholderTextColor={c.mutedForeground} style={[st.input, st.codeInput, { color: c.foreground, borderColor: c.input, backgroundColor: c.background }]} />
        <Text style={[st.label, { color: c.mutedForeground }]}>Nickname</Text>
        <TextInput accessibilityLabel="Nickname" testID="group-nickname" value={nickname} onChangeText={setNickname} maxLength={18} editable={!g.busy} autoCorrect={false} autoComplete="off"
          placeholder="Calm Otter" placeholderTextColor={c.mutedForeground} style={[st.input, { color: c.foreground, borderColor: c.input, backgroundColor: c.background }]} />
        <ActionButton label="Join activity" icon="log-in" loading={g.busy} disabled={!canJoin} onPress={() => { void g.join(code.trim(), nickname.trim()); }} />
      </View>

      {g.home ? <>
      <Text style={[st.heading, { color: c.foreground }]}>Active in your program</Text>
      {activities.length === 0 ? (
        <View style={[st.empty, { borderColor: c.border }]}>
          <Feather name="users" size={22} color={c.mutedForeground} />
          <Text style={[st.meta, { color: c.mutedForeground, textAlign: 'center' }]}>No group activities are open right now. Your counselor will share a code when one starts.</Text>
        </View>
      ) : activities.map((l) => (
        <View key={l.activityId} style={[st.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <View style={st.rowBetween}>
            <Text style={[st.cardTitle, { color: c.foreground, flex: 1 }]}>{l.title || ACTIVITY_TITLES[l.activityType]}</Text>
            <StatusPill label={STATUS_LABEL[l.status]} tone={l.status === 'in_progress' ? 'success' : 'neutral'} />
          </View>
          <Text style={[st.meta, { color: c.mutedForeground }]}>{ACTIVITY_TITLES[l.activityType]} · {l.mode === 'telehealth' ? 'Telehealth' : 'In person'} · Code {l.joinCode}</Text>
          <View style={st.rowGap}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Use code ${l.joinCode}`} onPress={() => setCode(l.joinCode)}
              style={({ pressed }) => [st.chip, { borderColor: c.primary, opacity: pressed ? 0.75 : 1, backgroundColor: code === l.joinCode ? c.accent : 'transparent' }]}>
              <Text style={[st.chipText, { color: c.primary }]}>{code === l.joinCode ? 'Code selected' : 'Choose code'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Resume ${l.title}`} disabled={g.busy} onPress={() => { void g.resume(l.activityId); }}
              style={({ pressed }) => [st.chip, { borderColor: c.border, opacity: g.busy ? 0.5 : pressed ? 0.75 : 1 }]}>
              <Text style={[st.chipText, { color: c.foreground }]}>Resume</Text>
            </Pressable>
          </View>
        </View>
      ))}

      <Text style={[st.heading, { color: c.foreground }]}>Your badges · {g.home?.activityPoints ?? 0} points</Text>
      {g.badgeError ? <NoticeCard icon="alert-circle" tone="warning" title="Approved badges could not refresh" body={g.badgeError} /> : null}
      {badges.length === 0 && !g.badgeError ? <Text style={[st.meta, { color: c.mutedForeground }]}>Badges your counselor awards will show up here.</Text> : null}
      {badges.map((b) => (
        <View key={b.id} style={[st.badge, { backgroundColor: c.card, borderColor: c.border }]}>
          <View style={[st.badgeIcon, { backgroundColor: c.secondary }]}><Feather name="award" size={20} color={c.primary} /></View>
          <View style={{ flex: 1 }}>
            <Text style={[st.cardTitle, { color: c.foreground }]}>{b.label}</Text>
             <Text style={[st.meta, { color: c.mutedForeground }]}>{b.sub}</Text>
          </View>
        </View>
      ))}
      </> : null}
    </ScreenShell>
  );
}

const st = StyleSheet.create({
  statusBar: { flexDirection: 'row', borderWidth: 1, borderRadius: 20, padding: 16, alignItems: 'center' },
  label: { fontSize: 12, fontFamily: 'Inter_600SemiBold', letterSpacing: 0.4 },
  nick: { fontSize: 20, fontFamily: 'Inter_700Bold' },
  meta: { fontSize: 13, lineHeight: 18, fontFamily: 'Inter_400Regular' },
  heading: { fontSize: 18, fontFamily: 'Inter_700Bold', marginTop: 8 },
  card: { borderWidth: 1, borderRadius: 20, padding: 16, gap: 10 },
  cardTitle: { fontSize: 16, fontFamily: 'Inter_700Bold' },
  input: { minHeight: 50, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, fontSize: 16, fontFamily: 'Inter_500Medium' },
  codeInput: { letterSpacing: 2, fontFamily: 'Inter_700Bold' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowGap: { flexDirection: 'row', gap: 10 },
  chip: { flex: 1, minHeight: 46, borderWidth: 1.5, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: 14, fontFamily: 'Inter_700Bold' },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 20, padding: 22, alignItems: 'center', gap: 8 },
  skeleton: { height: 96, borderRadius: 20 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 18, padding: 14 },
  badgeIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});

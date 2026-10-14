import { Feather } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { StatusPill } from '@/components/mase-ui';

/** Future Eva chat and voice surfaces. Not connected: no conversation or audio exists. */
export function EvaFutureShells() {
  const colors = useColors();
  return (
    <View style={styles.wrap}>
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.head}><Text style={[styles.title, { color: colors.foreground }]}>Chat with Eva</Text><StatusPill label="NOT CONNECTED" tone="neutral" /></View>
        <Text style={[styles.body, { color: colors.mutedForeground }]}>In-app chat is planned. There are no messages and nothing is sent.</Text>
        <View style={[styles.composer, { borderColor: colors.border, backgroundColor: colors.muted, opacity: 0.6 }]}>
          <TextInput editable={false} placeholder="Chat is not connected" placeholderTextColor={colors.mutedForeground} style={[styles.input, { color: colors.foreground }]} accessibilityLabel="Chat composer, disabled" />
          <Feather name="send" size={18} color={colors.mutedForeground} />
        </View>
      </View>
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.head}><Text style={[styles.title, { color: colors.foreground }]}>Talk in the app</Text><StatusPill label="NOT CONNECTED" tone="neutral" /></View>
        <Text style={[styles.body, { color: colors.mutedForeground }]}>In-app voice is planned. The microphone is never opened here.</Text>
        <View style={styles.states}>
          {['Connecting', 'Listening', 'Speaking'].map((s) => (
            <Text key={s} style={[styles.state, { color: colors.mutedForeground, borderColor: colors.border }]}>{s} · not connected</Text>
          ))}
        </View>
        <View accessibilityLabel="Microphone, disabled" style={[styles.mic, { backgroundColor: colors.muted, opacity: 0.6 }]}><Feather name="mic-off" size={22} color={colors.mutedForeground} /></View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  card: { borderWidth: 1, borderRadius: 20, padding: 16, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontFamily: 'Inter_700Bold', fontSize: 15 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19 },
  composer: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, minHeight: 44, gap: 8 },
  input: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 14 },
  states: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  state: { fontFamily: 'Inter_500Medium', fontSize: 11, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  mic: { alignSelf: 'center', width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
});

import { Feather } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';

export async function openTel(number: string): Promise<boolean> {
  try {
    const url = `tel:${number}`;
    if (!(await Linking.canOpenURL(url))) return false;
    await Linking.openURL(url);
    return true;
  } catch { return false; }
}

/** Always-visible crisis contacts. Rendered outside any ScrollView. */
export function EmergencyBar() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [failed, setFailed] = useState<string | null>(null);
  const dial = async (n: string) => { setFailed((await openTel(n)) ? null : n); };
  return (
    <View style={[styles.bar, { backgroundColor: colors.card, borderColor: colors.border, paddingBottom: Math.max(insets.bottom, 12) }]}>
      <Text style={[styles.note, { color: colors.mutedForeground }]}>Eva is not for emergencies. In crisis, call or text 988. For immediate danger, call 911.</Text>
      <View style={styles.row}>
        <Pressable testID="call-988" accessibilityRole="button" accessibilityLabel="Call 988 Suicide and Crisis Lifeline" onPress={() => void dial('988')}
          style={({ pressed }) => [styles.btn, { borderColor: colors.primary, opacity: pressed ? 0.7 : 1 }]}>
          <Feather name="phone" size={16} color={colors.primary} /><Text style={[styles.label, { color: colors.primary }]}>988 Crisis line</Text>
        </Pressable>
        <Pressable testID="call-911" accessibilityRole="button" accessibilityLabel="Call 911" onPress={() => void dial('911')}
          style={({ pressed }) => [styles.btn, { backgroundColor: colors.destructive, borderColor: colors.destructive, opacity: pressed ? 0.7 : 1 }]}>
          <Feather name="alert-octagon" size={16} color={colors.primaryForeground} /><Text style={[styles.label, { color: colors.primaryForeground }]}>Call 911</Text>
        </Pressable>
      </View>
      {failed ? <Text style={[styles.note, { color: colors.destructive }]}>This device could not open the dialer. Dial {failed} manually.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderTopWidth: 1, paddingHorizontal: 16, paddingTop: 10, gap: 8 },
  row: { flexDirection: 'row', gap: 10 },
  btn: { flex: 1, minHeight: 46, borderRadius: 14, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  label: { fontFamily: 'Inter_700Bold', fontSize: 14 },
  note: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 17 },
});

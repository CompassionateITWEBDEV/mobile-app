import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { NoticeCard, ScreenHeader, ScreenShell } from '@/components/mase-ui';
import { useApp } from '@/store/AppContext';

export default function MessagesScreen() {
  const colors = useColors();
  const router = useRouter();
  const { messages, sendMessage } = useApp();
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const submit = async () => {
    if (!draft.trim()) return;
    setSending(true);
    await sendMessage(draft);
    setDraft('');
    setSending(false);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior="padding" keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}>
      <ScreenShell contentStyle={styles.content}>
        <ScreenHeader title="Messages" subtitle="Secure conversations with your care team." action={<Pressable onPress={() => router.push('/profile')}><Feather name="info" size={21} color={colors.mutedForeground} /></Pressable>} />
        <NoticeCard icon="info" title="Not for emergencies" body="Messages are not monitored continuously. Use your organization’s crisis instructions for urgent support." />
        <View style={styles.thread}>
          <View style={[styles.threadHeader, { borderBottomColor: colors.border }]}>
            <View style={[styles.avatar, { backgroundColor: colors.accent }]}><Feather name="users" size={18} color={colors.primary} /></View>
            <View style={styles.threadHeaderCopy}><Text style={[styles.threadTitle, { color: colors.foreground }]}>Care team</Text><Text style={[styles.threadSub, { color: colors.mutedForeground }]}>Secure MASE Communication Center</Text></View>
            <View style={[styles.onlineDot, { backgroundColor: colors.success }]} />
          </View>
          {messages.map((message) => (
            <View key={message.id} style={[styles.messageRow, message.sender === 'patient' && styles.messageRowMine]}>
              <View style={[styles.bubble, { backgroundColor: message.sender === 'patient' ? colors.primary : colors.secondary }]}>
                <Text style={[styles.messageBody, { color: message.sender === 'patient' ? colors.primaryForeground : colors.foreground }]}>{message.body}</Text>
                <Text style={[styles.messageTime, { color: message.sender === 'patient' ? colors.accent : colors.mutedForeground }]}>{message.timestamp}{message.sender === 'patient' ? ` · ${message.state}` : ''}</Text>
              </View>
            </View>
          ))}
        </View>
        <View style={[styles.composer, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <TextInput value={draft} onChangeText={setDraft} placeholder="Write a secure message…" placeholderTextColor={colors.mutedForeground} multiline style={[styles.input, { color: colors.foreground }]} accessibilityLabel="Secure message" />
          <Pressable disabled={sending || !draft.trim()} onPress={() => void submit()} style={[styles.sendButton, { backgroundColor: colors.primary, opacity: sending || !draft.trim() ? 0.45 : 1 }]} accessibilityLabel="Send secure message">
            <Feather name="arrow-up" size={20} color={colors.primaryForeground} />
          </Pressable>
        </View>
      </ScreenShell>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { gap: 18 },
  thread: { gap: 15 },
  threadHeader: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingBottom: 15, borderBottomWidth: 1 },
  avatar: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  threadHeaderCopy: { flex: 1, gap: 2 },
  threadTitle: { fontFamily: 'Inter_700Bold', fontSize: 15 },
  threadSub: { fontFamily: 'Inter_400Regular', fontSize: 11 },
  onlineDot: { width: 8, height: 8, borderRadius: 4 },
  messageRow: { flexDirection: 'row', justifyContent: 'flex-start' },
  messageRowMine: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '85%', borderRadius: 18, padding: 13, gap: 7 },
  messageBody: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 21 },
  messageTime: { fontFamily: 'Inter_500Medium', fontSize: 10 },
  composer: { borderWidth: 1, borderRadius: 18, padding: 7, flexDirection: 'row', alignItems: 'flex-end', gap: 5 },
  input: { flex: 1, minHeight: 42, maxHeight: 100, paddingHorizontal: 10, paddingVertical: 9, fontFamily: 'Inter_400Regular', fontSize: 14 },
  sendButton: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
});
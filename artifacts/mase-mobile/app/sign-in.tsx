import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ActionButton, ScreenHeader, ScreenShell } from '@/components/mase-ui';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/store/AppContext';

export default function SignInScreen() {
  const colors = useColors();
  const router = useRouter();
  const [actorType, setActorType] = useState<'patient' | 'staff'>('patient');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const { signIn } = useApp();
  const submit = async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      await signIn(actorType, email, password);
      router.replace('/');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'MASE rejected the sign-in request.';
      setErrorMessage(message);
      Alert.alert('Unable to sign in', message);
    } finally {
      setLoading(false);
    }
  };
  return (
    <ScreenShell contentStyle={styles.content}>
      <ScreenHeader eyebrow="MASE Mobile" title="Sign in" subtitle="Use your MASE patient or staff account. Passwords are never stored on this device." />
      <View style={styles.switcher}>
        {(['patient', 'staff'] as const).map((value) => (
          <Text key={value} onPress={() => setActorType(value)} style={[styles.role, { color: actorType === value ? colors.primaryForeground : colors.mutedForeground, backgroundColor: actorType === value ? colors.primary : colors.card }]}>{value.toUpperCase()}</Text>
        ))}
      </View>
      <TextInput autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} placeholder="Email" placeholderTextColor={colors.mutedForeground} style={[styles.input, { borderColor: colors.border, color: colors.foreground, backgroundColor: colors.card }]} />
      <TextInput secureTextEntry value={password} onChangeText={setPassword} placeholder="Password" placeholderTextColor={colors.mutedForeground} style={[styles.input, { borderColor: colors.border, color: colors.foreground, backgroundColor: colors.card }]} />
      {errorMessage ? <Text style={[styles.error, { color: colors.destructive }]}>{errorMessage}</Text> : null}
      <ActionButton label="Sign in securely" loading={loading} disabled={!email.trim() || !password} onPress={() => void submit()} />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16 },
  switcher: { flexDirection: 'row', gap: 8 },
  role: { borderRadius: 12, padding: 12, fontFamily: 'Inter_700Bold', fontSize: 12 },
  input: { borderWidth: 1, borderRadius: 14, padding: 15, fontFamily: 'Inter_400Regular', fontSize: 15 },
  error: { fontFamily: 'Inter_500Medium', fontSize: 14 },
});
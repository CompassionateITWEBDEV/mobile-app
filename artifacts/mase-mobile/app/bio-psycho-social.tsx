import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TextInput, Alert, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { ScreenHeader, ActionButton, NoticeCard } from '@/components/mase-ui';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/store/AppContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BioPsychoSocialDraft } from '@/types/mase';

type DraftSectionKey = 'social' | 'cultural' | 'biological' | 'psychological';

const STEPS: ReadonlyArray<{
  id: DraftSectionKey | 'review';
  title: string;
  fields: ReadonlyArray<{ key: string; label: string; prompt: string }>;
}> = [
  { id: 'social', title: 'Social', fields: [{ key: 'livingArrangement', label: 'Living arrangement', prompt: 'Tell us where and with whom you currently live.' }, { key: 'supportSystem', label: 'People who support you', prompt: 'Who can you turn to for practical or emotional support?' }, { key: 'employmentStatus', label: 'Work, school, or daily activities', prompt: 'Share what your usual days currently look like.' }] },
  { id: 'cultural', title: 'Cultural', fields: [{ key: 'culturalBackground', label: 'Culture and identity', prompt: 'What parts of your culture or identity are important to your care?' }, { key: 'primaryLanguage', label: 'Language preferences', prompt: 'Which language do you prefer for care and communication?' }, { key: 'spiritualBeliefs', label: 'Community or spiritual beliefs', prompt: 'Share any beliefs or communities you would like your care team to respect.' }] },
  { id: 'biological', title: 'Health (biological)', fields: [{ key: 'generalHealth', label: 'Your general health', prompt: 'How would you describe your physical health right now?' }, { key: 'currentMedications', label: 'Current medications', prompt: 'List medications you currently take, or write “None.”' }, { key: 'physicalActivity', label: 'Movement and activity', prompt: 'What kinds of movement or physical activity are part of your routine?' }] },
  { id: 'psychological', title: 'Mood and coping (psychological)', fields: [{ key: 'currentMood', label: 'How you have been feeling', prompt: 'Describe your mood in your own words.' }, { key: 'stressStressors', label: 'Current sources of stress', prompt: 'What has felt difficult or stressful lately?' }, { key: 'copingMechanisms', label: 'What helps you cope', prompt: 'What helps you feel grounded, calm, or supported?' }] },
  { id: 'review', title: 'Review & Save draft', fields: [] },
];

export default function BioPsychoSocialScreen() {
  const { role, bioPsychoSocialDraft, bioPsychoSocialStatus, saveBioPsychoSocialDraft } = useApp();
  const router = useRouter();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [stepIndex, setStepIndex] = useState(0);
  
  const [draft, setDraft] = useState<BioPsychoSocialDraft | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (bioPsychoSocialDraft) {
      setDraft(JSON.parse(JSON.stringify(bioPsychoSocialDraft)));
    } else if (bioPsychoSocialStatus === 'not-available' || bioPsychoSocialStatus === 'error') {
      setDraft({}); // Will show unavailable guard instead
    } else if (bioPsychoSocialStatus === 'available') {
      setDraft({});
    }
  }, [bioPsychoSocialDraft, bioPsychoSocialStatus]);

  if (role !== 'patient') {
    return <Unavailable title="Not available" body="This workflow is only available to patients." onDone={() => router.replace('/')} />;
  }
  
  if (bioPsychoSocialStatus === 'loading' || draft === null) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  if (bioPsychoSocialStatus === 'not-available') {
    return <Unavailable title="Not available yet" body="This assessment is not available yet. Please check back later." onDone={() => router.back()} />;
  }
  if (bioPsychoSocialStatus === 'error') {
    return <Unavailable title="Unable to load your draft" body="MASE could not load this assessment right now. Return home and try refreshing again." onDone={() => router.replace('/')} />;
  }

  const handleSave = async (showFeedback = true) => {
    setBusy(true);
    try {
      await saveBioPsychoSocialDraft(draft);
      if (showFeedback) {
        Alert.alert('Draft saved', 'Your progress has been saved.');
      }
      return true;
    } catch (error: unknown) {
      Alert.alert('Draft not saved', error instanceof Error ? error.message : 'MASE could not save your draft.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const updateField = (section: DraftSectionKey, key: string, value: string) => {
    setDraft((previous) => ({
      ...(previous ?? {}),
      [section]: {
        ...(previous?.[section] ?? {}),
        [key]: value,
      },
    }));
  };

  const currentStep = STEPS[stepIndex];
  const isReview = currentStep.id === 'review';

  return (
    <KeyboardAwareScrollViewCompat
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={{ paddingTop: insets.top + 20, paddingBottom: insets.bottom + 32, paddingHorizontal: 20 }}
      bottomOffset={64}
      keyboardDismissMode="interactive"
    >
      <ScreenHeader eyebrow={`Step ${stepIndex + 1} of ${STEPS.length}`} title={currentStep.title} subtitle="Draft your personal profile at your own pace." />
      <View style={styles.progressWrap} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: STEPS.length, now: stepIndex + 1 }}>
        <View style={[styles.progressTrack, { backgroundColor: colors.muted }]}>
          <View style={[styles.progressFill, { backgroundColor: colors.primary, width: `${((stepIndex + 1) / STEPS.length) * 100}%` }]} />
        </View>
        <Text style={[styles.progressText, { color: colors.mutedForeground }]}>{stepIndex + 1} of {STEPS.length}</Text>
      </View>
      
      {!isReview ? (
        <View style={styles.fields}>
          {currentStep.fields.map(f => {
            const section = currentStep.id as DraftSectionKey;
            const val = draft[section]?.[f.key] ?? '';
            return (
              <View key={f.key} style={styles.field}>
                <Text style={[styles.label, { color: colors.foreground }]}>{f.label}</Text>
                <TextInput 
                  style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
                  multiline
                  placeholder={f.prompt}
                  placeholderTextColor={colors.mutedForeground}
                  value={val}
                  onChangeText={(text) => updateField(section, f.key, text)}
                />
              </View>
            );
          })}
        </View>
      ) : (
        <View style={styles.reviewContainer}>
          <NoticeCard icon="info" title="Draft only" body="This is a personal draft. Saving does not submit it for clinical scoring." />
          {STEPS.slice(0, 4).map(step => (
            <View key={step.id} style={[styles.reviewCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.reviewCardTitle, { color: colors.foreground }]}>{step.title}</Text>
              {step.fields.map(f => {
                const val = draft[step.id as DraftSectionKey]?.[f.key];
                return (
                  <View key={f.key} style={[styles.reviewRow, { borderTopColor: colors.border }]}>
                    <Text style={[styles.reviewLabel, { color: colors.mutedForeground }]}>{f.label}</Text>
                    <Text style={[styles.reviewValue, { color: colors.foreground }]}>{val || 'Not provided'}</Text>
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      )}

      <View style={styles.actions}>
        <ActionButton 
          label={isReview ? 'Save draft and exit' : 'Continue'} 
          icon={isReview ? 'save' : 'arrow-right'} 
          loading={busy}
          onPress={async () => {
            if (isReview) {
              if (await handleSave(true)) router.back();
            } else {
              setStepIndex(i => i + 1);
            }
          }} 
        />
        {!isReview && (
          <ActionButton 
            label="Save draft" 
            variant="secondary"
            icon="save"
            loading={busy}
            onPress={() => void handleSave(true)}
          />
        )}
        <ActionButton 
          label={stepIndex > 0 ? 'Back' : 'Close'} 
          variant="outline" 
          onPress={() => stepIndex > 0 ? setStepIndex(i => i - 1) : router.back()} 
          disabled={busy}
        />
      </View>
    </KeyboardAwareScrollViewCompat>
  );
}

function Unavailable({ title, body, onDone }: { title: string; body: string; onDone: () => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.unavailable, { backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <ScreenHeader title={title} />
      <NoticeCard icon="info" title="Status" body={body} />
      <ActionButton label="Return" icon="arrow-left" onPress={onDone} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  unavailable: { flex: 1, padding: 20, justifyContent: 'center', gap: 18 },
  fields: { gap: 16, marginVertical: 20 },
  progressWrap: { gap: 7, marginTop: 4 },
  progressTrack: { height: 8, borderRadius: 8, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 8 },
  progressText: { textAlign: 'right', fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  field: { gap: 8 },
  label: { fontSize: 15, fontFamily: 'Inter_600SemiBold' },
  input: { minHeight: 110, borderWidth: 1, borderRadius: 16, padding: 15, fontSize: 15, textAlignVertical: 'top', fontFamily: 'Inter_400Regular' },
  actions: { gap: 12, marginTop: 10 },
  reviewContainer: { gap: 16, marginVertical: 20 },
  reviewCard: { borderWidth: 1, borderRadius: 20, padding: 16 },
  reviewCardTitle: { fontSize: 17, fontFamily: 'Inter_700Bold', marginBottom: 8 },
  reviewRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 10, gap: 4 },
  reviewLabel: { fontSize: 13, fontFamily: 'Inter_500Medium' },
  reviewValue: { fontSize: 15, fontFamily: 'Inter_400Regular' },
});

import { Feather } from '@expo/vector-icons';
import { Redirect, useRouter } from 'expo-router';
import { config } from '@/config/env';
import LiveIntakeScreen from './bio-psycho-social';
import React, { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { ActionButton, NoticeCard, ScreenHeader, StatusPill } from '@/components/mase-ui';
import { useColors } from '@/hooks/useColors';
import { useApp } from '@/store/AppContext';
import type { IntakeAnswerMap, IntakeAnswerValue, IntakeItem, IntakeValidationIssue, PatientIntake } from '@/types/mase';

type Step = { kind: 'section'; index: number } | { kind: 'review' } | { kind: 'submitted' };

export default function IntakeScreen() {
  const { hasSession, role, featureEnabled } = useApp();
  if (!hasSession || role !== 'patient' || !featureEnabled('intake')) return <Redirect href="/" />;
  return config.isMockMode ? <MockIntakeScreen /> : <LiveIntakeScreen />;
}

function MockIntakeScreen() {
  const { role, intake, saveIntakeDraft, submitIntake } = useApp();
  const router = useRouter();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<Step>(intake?.status === 'submitted' ? { kind: 'submitted' } : { kind: 'section', index: 0 });
  const [answers, setAnswers] = useState<IntakeAnswerMap>(() => intake?.savedAnswers ?? {});
  const [issues, setIssues] = useState<IntakeValidationIssue[]>([]);
  const [busy, setBusy] = useState<'save' | 'submit' | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  const visibleItems = useMemo(() => intake ? intake.sections.flatMap((section) => section.items).filter((item) => isVisible(item, answers)) : [], [intake, answers]);
  const localIssues = useMemo(() => validateVisibleItems(visibleItems, answers), [visibleItems, answers]);
  const answeredRequired = visibleItems.filter((item) => item.required).length - localIssues.length;
  const requiredCount = visibleItems.filter((item) => item.required).length;
  const localProgress = requiredCount ? Math.round((answeredRequired / requiredCount) * 100) : 0;

  if (role !== 'patient') {
    return <Unavailable title="Patient intake is not available" body="This MASE workflow is only available in the patient experience." onDone={() => router.replace('/')} />;
  }
  if (!intake) {
    return <Unavailable title="No intake assigned" body="MASE has not supplied an admission intake for this account." onDone={() => router.replace('/')} />;
  }

  const updateAnswer = (itemId: string, value: IntakeAnswerValue) => {
    setAnswers((current) => ({ ...current, [itemId]: value }));
    setIssues((current) => current.filter((issue) => issue.itemId !== itemId));
  };

  const saveDraft = async () => {
    setBusy('save');
    try {
      await saveIntakeDraft(answers);
      Alert.alert('Draft saved', 'MASE confirmed your progress. You can safely resume later.');
    } catch (error) {
      Alert.alert('Draft not saved', error instanceof Error ? error.message : 'MASE could not save this draft.');
    } finally {
      setBusy(null);
    }
  };

  const continueFromSection = () => {
    if (step.kind !== 'section') return;
    const sectionIssues = validateVisibleItems(intake.sections[step.index].items.filter((item) => isVisible(item, answers)), answers);
    if (sectionIssues.length) {
      setIssues(sectionIssues);
      return;
    }
    setIssues([]);
    setStep(step.index === intake.sections.length - 1 ? { kind: 'review' } : { kind: 'section', index: step.index + 1 });
  };

  const submit = async () => {
    const validation = validateVisibleItems(visibleItems, answers);
    if (validation.length) {
      setIssues(validation);
      setStep({ kind: 'section', index: findSectionIndex(intake, validation[0].itemId) });
      return;
    }
    setBusy('submit');
    try {
      const result = await submitIntake(answers);
      if (result.validation.length) {
        setIssues(result.validation);
        setStep({ kind: 'section', index: findSectionIndex(result.intake, result.validation[0].itemId) });
      } else if (result.intake.status === 'submitted') {
        setStep({ kind: 'submitted' });
      }
    } catch (error) {
      Alert.alert('Intake not submitted', error instanceof Error ? error.message : 'MASE could not receive this intake.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <KeyboardAwareScrollViewCompat
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={{ paddingTop: insets.top + 20, paddingBottom: insets.bottom + 32, paddingHorizontal: 20 }}
      bottomOffset={64}
      keyboardDismissMode="interactive"
    >
      {step.kind === 'submitted' ? (
        <Submitted intake={intake} onDone={() => router.replace('/')} />
      ) : step.kind === 'review' ? (
        <>
          <ScreenHeader eyebrow="Final review" title="Review and confirm" subtitle="Check your responses before sending them to MASE." />
          <Progress value={100} label="Ready for review" />
          {intake.sections.map((section) => (
            <View key={section.id} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text style={[styles.cardTitle, { color: colors.foreground }]}>{section.title}</Text>
              {section.items.filter((item) => item.kind !== 'content' && isVisible(item, answers)).map((item) => (
                <View key={item.id} style={[styles.reviewRow, { borderTopColor: colors.border }]}>
                  <Text style={[styles.reviewLabel, { color: colors.mutedForeground }]}>{item.title}</Text>
                  <Text style={[styles.reviewValue, { color: colors.foreground }]}>{formatAnswer(item, answers[item.id])}</Text>
                </View>
              ))}
            </View>
          ))}
          <Pressable testID="intake-submit-confirmation" accessibilityRole="checkbox" accessibilityState={{ checked: confirmed }} onPress={() => setConfirmed((value) => !value)} style={[styles.confirm, { backgroundColor: colors.card, borderColor: confirmed ? colors.primary : colors.border }]}>
            <Feather name={confirmed ? 'check-square' : 'square'} size={22} color={confirmed ? colors.primary : colors.mutedForeground} />
            <Text style={[styles.confirmText, { color: colors.foreground }]}>I confirm these answers are complete and I am ready to submit them to MASE.</Text>
          </Pressable>
          <ActionButton label="Submit to MASE" icon="send" loading={busy === 'submit'} disabled={!confirmed} onPress={() => void submit()} />
          <ActionButton label="Edit answers" variant="outline" onPress={() => setStep({ kind: 'section', index: 0 })} />
        </>
      ) : (
        <>
          <ScreenHeader eyebrow={`Step ${step.index + 1} of ${intake.sections.length}`} title={intake.sections[step.index].title} subtitle={intake.sections[step.index].description} />
          <Progress value={Math.max(intake.completionPercentage, localProgress)} label={`${Math.max(intake.completionPercentage, localProgress)}% complete`} />
          {issues.length ? <NoticeCard icon="alert-circle" title="Complete the required items" body={issues.map((issue) => issue.message).join(' ')} tone="warning" /> : null}
          {intake.sections[step.index].items.filter((item) => isVisible(item, answers)).map((item) => (
            <IntakeField key={item.id} item={item} value={answers[item.id]} invalid={issues.some((issue) => issue.itemId === item.id)} onChange={(value) => updateAnswer(item.id, value)} />
          ))}
          <ActionButton label={step.index === intake.sections.length - 1 ? 'Review intake' : 'Continue'} icon="arrow-right" onPress={continueFromSection} />
          <ActionButton label="Save and exit" icon="save" variant="secondary" loading={busy === 'save'} onPress={() => void saveDraft()} />
          {step.index > 0 ? <ActionButton label="Previous section" variant="outline" onPress={() => setStep({ kind: 'section', index: step.index - 1 })} /> : <ActionButton label="Close" variant="outline" onPress={() => router.back()} />}
        </>
      )}
    </KeyboardAwareScrollViewCompat>
  );
}

function IntakeField({ item, value, invalid, onChange }: { item: IntakeItem; value?: IntakeAnswerValue; invalid: boolean; onChange: (value: IntakeAnswerValue) => void }) {
  const colors = useColors();
  if (item.kind === 'content') return <View style={[styles.hero, { backgroundColor: colors.navy }]}><Feather name="book-open" size={25} color={colors.accent} /><Text style={[styles.heroTitle, { color: colors.card }]}>{item.title}</Text><Text style={[styles.heroBody, { color: colors.accent }]}>{item.body}</Text></View>;
  if (item.kind === 'text') return <View style={styles.field}><FieldTitle item={item} /><TextInput testID={`intake-${item.id}`} value={typeof value === 'string' ? value : ''} onChangeText={onChange} multiline placeholder="Enter your response" placeholderTextColor={colors.mutedForeground} style={[styles.input, { color: colors.foreground, backgroundColor: colors.card, borderColor: invalid ? colors.destructive : colors.border }]} /></View>;
  if (item.kind === 'acknowledgement' || item.kind === 'consent') return <Pressable testID={`intake-${item.id}`} accessibilityRole="checkbox" accessibilityState={{ checked: value === true }} onPress={() => onChange(value !== true)} style={[styles.checkCard, { backgroundColor: colors.card, borderColor: invalid ? colors.destructive : value === true ? colors.primary : colors.border }]}><Feather name={value === true ? 'check-square' : 'square'} size={23} color={value === true ? colors.primary : colors.mutedForeground} /><View style={styles.checkCopy}><FieldTitle item={item} />{item.body ? <Text style={[styles.help, { color: colors.mutedForeground }]}>{item.body}</Text> : null}</View></Pressable>;
  return <View style={styles.field}><FieldTitle item={item} /><View style={styles.options}>{item.options?.map((option) => {
    const selected = item.kind === 'multi-choice' ? Array.isArray(value) && value.includes(option.value) : value === option.value;
    return <Pressable key={option.value} testID={`intake-${item.id}-${option.value}`} accessibilityRole={item.kind === 'multi-choice' ? 'checkbox' : 'radio'} accessibilityState={{ checked: selected }} onPress={() => {
      if (item.kind === 'multi-choice') {
        const current = Array.isArray(value) ? value : [];
        onChange(selected ? current.filter((entry) => entry !== option.value) : [...current, option.value]);
      } else onChange(option.value);
    }} style={[styles.option, { backgroundColor: selected ? `${colors.primary}18` : colors.card, borderColor: selected ? colors.primary : invalid ? colors.destructive : colors.border }]}><Feather name={selected ? 'check-circle' : 'circle'} size={19} color={selected ? colors.primary : colors.mutedForeground} /><Text style={[styles.optionText, { color: colors.foreground }]}>{option.label}</Text></Pressable>;
  })}</View></View>;
}

function FieldTitle({ item }: { item: IntakeItem }) {
  const colors = useColors();
  return <View style={styles.titleRow}><Text style={[styles.fieldTitle, { color: colors.foreground }]}>{item.title}</Text>{item.required ? <StatusPill label="Required" tone="warning" /> : <StatusPill label="Optional" />}</View>;
}

function Progress({ value, label }: { value: number; label: string }) {
  const colors = useColors();
  return <View style={styles.progressWrap}><View style={[styles.progressTrack, { backgroundColor: colors.muted }]}><View style={[styles.progressFill, { backgroundColor: colors.primary, width: `${Math.min(value, 100)}%` }]} /></View><Text style={[styles.progressLabel, { color: colors.mutedForeground }]}>{label}</Text></View>;
}

function Submitted({ intake, onDone }: { intake: PatientIntake; onDone: () => void }) {
  const colors = useColors();
  return <><ScreenHeader eyebrow="MASE confirmed" title="Intake complete" subtitle={intake.submittedAtLabel} /><View style={[styles.complete, { backgroundColor: colors.secondary }]}><View style={[styles.completeIcon, { backgroundColor: colors.success }]}><Feather name="check" size={29} color={colors.primaryForeground} /></View><Text style={[styles.completeTitle, { color: colors.foreground }]}>Your intake was received.</Text><Text style={[styles.completeBody, { color: colors.mutedForeground }]}>{intake.portalHandoffMessage ?? 'Your completed intake is available in the patient portal and care-team workflow.'}</Text><NoticeCard icon="shield" title="MASE remains the source of truth" body="The mobile app does not determine eligibility, score assessments, or make treatment decisions." /></View><ActionButton label="Return home" icon="home" onPress={onDone} /></>;
}

function Unavailable({ title, body, onDone }: { title: string; body: string; onDone: () => void }) {
  return <View style={styles.unavailable}><ScreenHeader title={title} /><NoticeCard icon="info" title="Nothing to complete" body={body} /><ActionButton label="Return home" icon="home" onPress={onDone} /></View>;
}

function isVisible(item: IntakeItem, answers: IntakeAnswerMap) {
  if (!item.condition) return true;
  const actual = answers[item.condition.questionId];
  return item.condition.operator === 'equals' ? actual === item.condition.value : Array.isArray(actual) && actual.includes(String(item.condition.value));
}

function validateVisibleItems(items: IntakeItem[], answers: IntakeAnswerMap): IntakeValidationIssue[] {
  return items.filter((item) => item.required).filter((item) => {
    const answer = answers[item.id];
    return answer === undefined || answer === '' || answer === false || (Array.isArray(answer) && answer.length === 0);
  }).map((item) => ({ itemId: item.id, message: `${item.title} is required.` }));
}

function findSectionIndex(intake: PatientIntake, itemId: string) {
  const index = intake.sections.findIndex((section) => section.items.some((item) => item.id === itemId));
  return Math.max(index, 0);
}

function formatAnswer(item: IntakeItem, answer?: IntakeAnswerValue) {
  if (answer === undefined || answer === '' || (Array.isArray(answer) && !answer.length)) return 'Not provided';
  if (typeof answer === 'boolean') return answer ? 'Confirmed' : 'Not confirmed';
  const values = Array.isArray(answer) ? answer : [answer];
  return values.map((value) => item.options?.find((option) => option.value === value)?.label ?? String(value)).join(', ');
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  unavailable: { flex: 1, padding: 20, justifyContent: 'center', gap: 18 },
  progressWrap: { gap: 7, marginBottom: 6 },
  progressTrack: { height: 8, borderRadius: 8, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 8 },
  progressLabel: { fontSize: 12, fontFamily: 'Inter_600SemiBold', textAlign: 'right' },
  hero: { borderRadius: 22, padding: 20, gap: 10 },
  heroTitle: { fontSize: 20, fontFamily: 'Inter_700Bold' },
  heroBody: { fontSize: 14, lineHeight: 21, fontFamily: 'Inter_400Regular' },
  field: { gap: 11, marginTop: 18 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  fieldTitle: { flex: 1, fontSize: 16, lineHeight: 22, fontFamily: 'Inter_600SemiBold' },
  help: { fontSize: 13, lineHeight: 19, fontFamily: 'Inter_400Regular' },
  input: { minHeight: 110, borderWidth: 1, borderRadius: 16, padding: 15, fontSize: 15, lineHeight: 21, textAlignVertical: 'top', fontFamily: 'Inter_400Regular' },
  checkCard: { flexDirection: 'row', gap: 12, padding: 16, borderWidth: 1, borderRadius: 18, marginTop: 16, alignItems: 'flex-start' },
  checkCopy: { flex: 1, gap: 5 },
  options: { gap: 9 },
  option: { minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, borderWidth: 1, borderRadius: 15 },
  optionText: { flex: 1, fontSize: 14, fontFamily: 'Inter_500Medium' },
  card: { borderWidth: 1, borderRadius: 20, padding: 17, marginBottom: 14 },
  cardTitle: { fontSize: 17, fontFamily: 'Inter_700Bold', marginBottom: 5 },
  reviewRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 12, gap: 4 },
  reviewLabel: { fontSize: 12, lineHeight: 17, fontFamily: 'Inter_500Medium' },
  reviewValue: { fontSize: 14, lineHeight: 20, fontFamily: 'Inter_600SemiBold' },
  confirm: { flexDirection: 'row', gap: 12, padding: 16, borderWidth: 1, borderRadius: 18, marginVertical: 5 },
  confirmText: { flex: 1, fontSize: 14, lineHeight: 20, fontFamily: 'Inter_500Medium' },
  complete: { borderRadius: 24, padding: 22, alignItems: 'center', gap: 12, marginBottom: 20 },
  completeIcon: { width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center' },
  completeTitle: { fontSize: 21, fontFamily: 'Inter_700Bold', textAlign: 'center' },
  completeBody: { fontSize: 14, lineHeight: 21, fontFamily: 'Inter_400Regular', textAlign: 'center' },
});
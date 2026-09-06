import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useColors } from '@/hooks/useColors';

export type IconName = React.ComponentProps<typeof Feather>['name'];

export function BrandMark({ size = 34 }: { size?: number }) {
  const colors = useColors();
  return (
    <View style={[styles.brandMark, { width: size, height: size, borderRadius: size * 0.32, backgroundColor: colors.primary }]}>
      <View style={[styles.brandBridge, { backgroundColor: colors.accent }]} />
      <View style={[styles.brandDot, { backgroundColor: colors.card }]} />
    </View>
  );
}

export function DevBanner() {
  const colors = useColors();
  return (
    <View style={[styles.devBanner, { backgroundColor: colors.navy }]}>
      <Feather name="code" size={13} color={colors.accent} />
      <Text style={[styles.devBannerText, { color: colors.accent }]}>DEVELOPMENT MODE · MASE API MOCK</Text>
    </View>
  );
}

export function ScreenShell({
  children,
  scroll = true,
  contentStyle,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  contentStyle?: object;
}) {
  const colors = useColors();
  const Container = scroll ? ScrollView : View;
  return (
    <Container
      style={[styles.shell, { backgroundColor: colors.background }]}
      contentContainerStyle={scroll ? [styles.shellContent, contentStyle] : undefined}
      showsVerticalScrollIndicator={false}
    >
      {children}
    </Container>
  );
}

export function ScreenHeader({
  eyebrow,
  title,
  subtitle,
  action,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  const colors = useColors();
  return (
    <View style={styles.screenHeader}>
      <View style={styles.headerCopy}>
        {eyebrow ? <Text style={[styles.eyebrow, { color: colors.primary }]}>{eyebrow}</Text> : null}
        <Text style={[styles.title, { color: colors.foreground }]}>{title}</Text>
        {subtitle ? <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>{subtitle}</Text> : null}
      </View>
      {action}
    </View>
  );
}

export function IconButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityLabel={label}
      testID={`icon-button-${label.toLowerCase().replaceAll(' ', '-')}`}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => [styles.iconButton, { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.72 : 1 }]}
    >
      <Feather name={icon} size={19} color={colors.foreground} />
    </Pressable>
  );
}

export function ActionButton({
  label,
  icon,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'danger';
  loading?: boolean;
  disabled?: boolean;
}) {
  const colors = useColors();
  const backgroundColor =
    variant === 'primary' ? colors.primary : variant === 'danger' ? colors.destructive : variant === 'secondary' ? colors.secondary : 'transparent';
  const foregroundColor = variant === 'outline' ? colors.primary : variant === 'secondary' ? colors.secondaryForeground : colors.primaryForeground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={`action-${label.toLowerCase().replaceAll(' ', '-')}`}
      disabled={disabled || loading}
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
      style={({ pressed }) => [
        styles.actionButton,
        { backgroundColor, borderColor: colors.primary, opacity: disabled || loading ? 0.48 : pressed ? 0.78 : 1 },
        variant === 'outline' && styles.outlineButton,
      ]}
    >
      {loading ? <ActivityIndicator color={foregroundColor} /> : icon ? <Feather name={icon} size={18} color={foregroundColor} /> : null}
      <Text style={[styles.actionLabel, { color: foregroundColor }]}>{label}</Text>
    </Pressable>
  );
}

export function FeatureCard({
  icon,
  title,
  description,
  tint = 'primary',
  onPress,
  badge,
}: {
  icon: IconName;
  title: string;
  description: string;
  tint?: 'primary' | 'coral' | 'navy';
  onPress: () => void;
  badge?: string;
}) {
  const colors = useColors();
  const color = tint === 'coral' ? colors.coral : tint === 'navy' ? colors.navy : colors.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      style={({ pressed }) => [styles.featureCard, { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.78 : 1 }]}
    >
      <View style={[styles.featureIcon, { backgroundColor: `${color}18` }]}>
        <Feather name={icon} size={21} color={color} />
      </View>
      <View style={styles.featureCopy}>
        <View style={styles.featureTitleRow}>
          <Text style={[styles.featureTitle, { color: colors.foreground }]}>{title}</Text>
          {badge ? <Text style={[styles.badge, { color, backgroundColor: `${color}18` }]}>{badge}</Text> : null}
        </View>
        <Text style={[styles.featureDescription, { color: colors.mutedForeground }]}>{description}</Text>
      </View>
      <Feather name="chevron-right" size={20} color={colors.mutedForeground} />
    </Pressable>
  );
}

export function StatusPill({ label, tone = 'neutral' }: { label: string; tone?: 'success' | 'warning' | 'neutral' | 'danger' }) {
  const colors = useColors();
  const color = tone === 'success' ? colors.success : tone === 'warning' ? colors.warning : tone === 'danger' ? colors.destructive : colors.primary;
  return <Text style={[styles.statusPill, { color, backgroundColor: `${color}18` }]}>{label}</Text>;
}

export function NoticeCard({ icon, title, body, tone = 'info' }: { icon: IconName; title: string; body: string; tone?: 'info' | 'warning' }) {
  const colors = useColors();
  const color = tone === 'warning' ? colors.warning : colors.primary;
  return (
    <View style={[styles.noticeCard, { backgroundColor: `${color}12`, borderColor: `${color}30` }]}>
      <Feather name={icon} size={20} color={color} />
      <View style={styles.noticeCopy}>
        <Text style={[styles.noticeTitle, { color: colors.foreground }]}>{title}</Text>
        <Text style={[styles.noticeBody, { color: colors.mutedForeground }]}>{body}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1 },
  shellContent: { padding: 20, paddingBottom: 116 },
  screenHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 22 },
  headerCopy: { flex: 1, gap: 4 },
  eyebrow: { fontSize: 12, fontFamily: 'Inter_700Bold', letterSpacing: 1.2, textTransform: 'uppercase' },
  title: { fontSize: 30, lineHeight: 36, fontFamily: 'Inter_700Bold', letterSpacing: -0.6 },
  subtitle: { fontSize: 15, lineHeight: 22, fontFamily: 'Inter_400Regular', maxWidth: 320 },
  brandMark: { alignItems: 'center', justifyContent: 'center' },
  brandBridge: { width: '55%', height: '25%', borderRadius: 6, transform: [{ rotate: '-25deg' }] },
  brandDot: { width: 7, height: 7, borderRadius: 4, position: 'absolute', right: '21%', top: '22%' },
  devBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 13, paddingVertical: 8, borderRadius: 10, marginBottom: 18 },
  devBannerText: { fontSize: 10, fontFamily: 'Inter_700Bold', letterSpacing: 0.8 },
  iconButton: { width: 42, height: 42, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  actionButton: { minHeight: 52, paddingHorizontal: 18, borderRadius: 16, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 9, borderWidth: 1 },
  outlineButton: { borderWidth: 1 },
  actionLabel: { fontSize: 15, fontFamily: 'Inter_700Bold' },
  featureCard: { minHeight: 92, borderRadius: 22, borderWidth: 1, padding: 16, alignItems: 'center', flexDirection: 'row', gap: 13 },
  featureIcon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  featureCopy: { flex: 1, gap: 5 },
  featureTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  featureTitle: { fontSize: 16, fontFamily: 'Inter_700Bold' },
  featureDescription: { fontSize: 13, lineHeight: 18, fontFamily: 'Inter_400Regular' },
  badge: { fontSize: 10, fontFamily: 'Inter_700Bold', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' },
  statusPill: { fontSize: 11, fontFamily: 'Inter_700Bold', paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8, overflow: 'hidden' },
  noticeCard: { flexDirection: 'row', gap: 12, padding: 15, borderRadius: 18, borderWidth: 1 },
  noticeCopy: { flex: 1, gap: 4 },
  noticeTitle: { fontSize: 14, fontFamily: 'Inter_700Bold' },
  noticeBody: { fontSize: 13, lineHeight: 19, fontFamily: 'Inter_400Regular' },
});
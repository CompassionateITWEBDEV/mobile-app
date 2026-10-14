import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { ActionButton, NoticeCard } from './mase-ui';
import { useColors } from '@/hooks/useColors';
import { saveMobileConsent } from '@/services/careApi';
import type { MobileConsent } from '@/types/care';

export function OperationalConsentReview({ items, reload }: { items: MobileConsent[]; reload: () => Promise<void> }) {
  const colors = useColors();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const save = async (item: MobileConsent, decision: 'consented' | 'declined') => {
    if (saving) return;
    setSaving(true); setError(null);
    const result = await saveMobileConsent(item, decision);
    if (!alive.current) return;
    setSaving(false);
    if (result.status !== 'available') { setError(result.message); return; }
    // Always fetch current documents/decisions; never replay an outdated signature.
    await reload();
  };
  return <View style={{ gap: 16 }}>
    <NoticeCard icon="lock" title="Review required consents" body="Face and location consent are required for mobile dose verification. You may decline and contact your clinic for help. Device permissions are requested separately." />
    {error ? <><NoticeCard icon="alert-circle" title="Choice not confirmed" body={error} tone="warning" /><ActionButton label="Reload current consent text" variant="outline" onPress={() => void reload()} /></> : null}
    {items.filter((item) => item.consentKey !== 'eva_recording').map((item) => <View key={item.consentKey} style={{ gap: 12 }}>
      <Text style={{ color: colors.foreground, fontFamily: 'Inter_700Bold', fontSize: 17 }}>{item.title}</Text>
      <Text style={{ color: colors.foreground, fontSize: 14, lineHeight: 21 }}>{item.text}</Text>
      <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Current choice: {item.decision ?? 'Not signed'}</Text>
      <ActionButton label={`Consent to ${item.consentKey === 'location' ? 'location' : 'facial verification'}`} disabled={saving || !!error} onPress={() => void save(item, 'consented')} />
      <ActionButton label="Decline" variant="outline" disabled={saving || !!error} onPress={() => void save(item, 'declined')} />
    </View>)}
  </View>;
}

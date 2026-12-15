import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScrollView } from 'react-native';
import { useRequireSession } from '../../notify/useRequireSession';
import { useDiscord } from '../../store/discord';
import { CAPTURES_LABEL, WEBHOOK_CHANNELS, WEBHOOK_NOTE } from '../../discord/format';
import { LoadState, st } from '../../gm/Shell';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Toast } from '../../ui/Toast';
import { Button, Field, Row } from '../../ui/kit';
import { colors, font, spacing } from '../../theme';

export default function DiscordRoute() {
  const signedIn = useRequireSession('/gm/discord');
  return signedIn ? <DiscordScreen /> : null;
}

function DiscordScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const status = useDiscord((s) => s.webhooks);
  const error = useDiscord((s) => s.error);
  const notice = useDiscord((s) => s.notice);
  const [loadError, setLoadError] = useState<string | null>(null);
  const load = useCallback(() => {
    useDiscord.getState().loadWebhooks().then(() => setLoadError(null), (e) => setLoadError((e as Error)?.message || 'Could not load the Discord settings.'));
  }, []);
  useFocusEffect(load);
  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title="DISCORD WEBHOOKS" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl * 3 }} keyboardShouldPersistTaps="handled">
        {status === null ? <LoadState loadError={loadError} retry={load} what="DISCORD" /> : <Webhooks />}
      </ScrollView>
      <Toast error={error} notice={notice} onDismiss={() => { useDiscord.getState().clearError(); useDiscord.getState().setNotice(null); }} />
    </View>
  );
}

function Webhooks() {
  const status = useDiscord((s) => s.webhooks)!;
  // (the typed URLs live only in this screen's state: sent once on SAVE, then emptied; the server never sends one back)
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [captures, setCaptures] = useState(status.captures);
  const [busy, setBusy] = useState(false);

  async function save(test: boolean, values: Record<string, string | boolean>, forget: string[]) {
    setBusy(true);
    try {
      await useDiscord.getState().saveWebhooks(values, test);
      setUrls((u) => { const next = { ...u }; for (const k of forget) delete next[k]; return next; });
    } catch { /* the store shows the PC's text; the typed URLs stay for a retry */ } finally { setBusy(false); }
  }
  const typed = () => {
    const out: Record<string, string | boolean> = { captures };
    for (const c of WEBHOOK_CHANNELS) { const v = (urls[c.key] ?? '').trim(); if (v) out[c.key] = v; }
    return out;
  };
  const forgetAll = WEBHOOK_CHANNELS.map((c) => c.key);

  return (
    <View>
      {WEBHOOK_CHANNELS.map((c) => {
        const set = status[c.key];
        return (
          <View key={c.key} style={st.card}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={{ color: colors.text, fontFamily: font.mono }}>{c.label}</Text>
              <Text style={{ color: set ? colors.green : colors.muted, fontFamily: font.mono, fontWeight: '700' }}>{set ? 'SET' : 'NOT SET'}</Text>
            </Row>
            <Field label={set ? 'REPLACE WITH' : 'URL'} value={urls[c.key] ?? ''} onChangeText={(v) => setUrls({ ...urls, [c.key]: v })}
              secure placeholder="Leave blank to keep it" />
            {set ? <Button label="CLEAR" kind="danger" disabled={busy} onPress={() => void save(false, { [c.key]: '' }, [c.key])} /> : null}
          </View>
        );
      })}
      <View style={{ marginTop: spacing.md }}>
        <Button label={`${captures ? '[X]' : '[ ]'} ${CAPTURES_LABEL}`} kind="plain" onPress={() => setCaptures(!captures)} />
      </View>
      <Text style={st.muted}>{WEBHOOK_NOTE}</Text>
      <Button label="SAVE" disabled={busy} onPress={() => void save(false, typed(), forgetAll)} />
      <Button label="SAVE AND SEND TEST" kind="plain" disabled={busy} onPress={() => void save(true, typed(), forgetAll)} />
    </View>
  );
}

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../notify/useRequireSession';
import { useSession } from '../../store/session';
import { useDocuments } from '../../store/documents';
import { createdToSend, deleteQuestion, rowLine, stamp } from '../../documents/format';
import { Toast } from '../../ui/Toast';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Button, Field } from '../../ui/kit';
import { Stepper } from '../../ui/Stepper';
import { colors, font, spacing } from '../../theme';

export default function DocumentRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const signedIn = useRequireSession(`/documents/${id}`);
  return signedIn ? <DocumentScreen /> : null;
}

type Draft = { title: string; body: string; clearance: number; created_at: string; original_created: string; expected: string | null };

function DocumentScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const did = Number(id);
  const admin = useSession((s) => s.current?.user.is_admin) ?? false;
  const opened = useDocuments((s) => s.opened);
  const history = useDocuments((s) => s.history);
  const form = useDocuments((s) => s.form);
  const revoked = useDocuments((s) => s.revoked);
  const error = useDocuments((s) => s.error);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);
  const leaving = useRef(false);

  useFocusEffect(useCallback(() => {
    if (!leaving.current) {
      void useDocuments.getState().open(did);
      void useDocuments.getState().loadForm();
    }
  }, [did]));
  useEffect(() => () => {
    useDocuments.getState().close(did);
    useDocuments.getState().clearError();
  }, [did]);

  // The server refused THIS document (or it is gone): the list shows why (its Toast keeps the text); go back, once.
  useEffect(() => {
    if (revoked !== did || leaving.current) return;
    leaving.current = true;
    router.back();
  }, [revoked, did, router]);

  const doc = opened && opened.id === did ? opened : null;

  function startEdit() {
    if (!doc) return;
    setFail('');
    setDraft({ title: doc.title, body: doc.body, clearance: doc.clearance, created_at: stamp(doc.created_at), original_created: stamp(doc.created_at), expected: doc.updated_at ?? null });
  }

  async function save() {
    if (!draft) return;
    setBusy(true);
    setFail('');
    useDocuments.getState().clearError();
    try {
      const r = await useDocuments.getState().save(did, {
        title: draft.title.trim(), body: draft.body, clearance: draft.clearance,
        created_at: createdToSend(draft.created_at, draft.original_created), expected_updated_at: draft.expected,
      });
      setDraft(null);
      if (r.notice) Alert.alert('DOCUMENT SAVED', r.notice);
    } catch (e) {
      if (!useDocuments.getState().error) setFail((e as { message?: string }).message || 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  function confirmDelete() {
    if (!doc) return;
    Alert.alert('DELETE', deleteQuestion(doc.title), [
      { text: 'CANCEL', style: 'cancel' },
      {
        text: 'DELETE', style: 'destructive', onPress: () => {
          void (async () => {
            setBusy(true);
            setFail('');
            useDocuments.getState().clearError();
            try {
              await useDocuments.getState().remove(did);
              leaving.current = true;
              router.back();
            } catch (e) {
              if (!useDocuments.getState().error) setFail((e as { message?: string }).message || 'Could not delete it.');
            } finally {
              setBusy(false);
            }
          })();
        },
      },
    ]);
  }

  async function showHistory() {
    setFail('');
    try { await useDocuments.getState().loadHistory(did); } catch (e) {
      if (!useDocuments.getState().error) setFail((e as { message?: string }).message || 'Could not load the history.');
    }
  }

  const toast = <Toast error={fail || error} onDismiss={() => { setFail(''); useDocuments.getState().clearError(); }} />;
  const title = draft ? 'EDIT DOCUMENT' : 'DOCUMENT';
  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title={title} onBack={() => { leaving.current = true; navigation.goBack(); }} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl * 3 }} keyboardShouldPersistTaps="handled">
        {!doc ? <Text style={st.muted}>{error ? '' : 'LOADING THE DOCUMENT...'}</Text> : draft ? (
          <>
            <Field label="Title" value={draft.title} onChangeText={(v) => setDraft({ ...draft, title: v })} autoCapitalize="sentences" />
            <Stepper label="Clearance" value={draft.clearance} range={{ min: 1, max: Math.max(form?.clearance_max ?? doc.clearance, doc.clearance) }}
              onChange={(v) => setDraft({ ...draft, clearance: v })} />
            <Field label="Created at" value={draft.created_at} onChangeText={(v) => setDraft({ ...draft, created_at: v })} placeholder="YYYY-MM-DD HH:MM" />
            <Field label="Body" value={draft.body} onChangeText={(v) => setDraft({ ...draft, body: v })} multiline autoCapitalize="sentences" />
            <Button label="SAVE" onPress={() => void save()} disabled={busy || !draft.title.trim() || !draft.body.trim()} />
            <Button label="CANCEL" kind="plain" onPress={() => setDraft(null)} disabled={busy} />
          </>
        ) : (
          <>
            <Text style={st.docTitle}>{doc.title}</Text>
            <Text style={st.muted}>{rowLine(doc)}</Text>
            <Text style={st.muted}>{`Created ${stamp(doc.created_at)}  ·  Updated ${stamp(doc.updated_at)}${doc.updated_by_name ? ` by ${doc.updated_by_name}` : ''}`}</Text>
            <Text style={st.body} selectable>{doc.body}</Text>
            <Button label="EDIT" onPress={startEdit} disabled={busy} />
            <Button label="DELETE" kind="danger" onPress={confirmDelete} disabled={busy} />
            {admin ? <Button label="VERSION HISTORY" kind="plain" onPress={() => void showHistory()} /> : null}
            {history ? history.map((h) => (
              <View key={h.id} style={st.card}>
                <Text style={st.hTitle}>{h.title}</Text>
                <Text style={st.muted}>{`${stamp(h.changed_at)}${h.changed_by_name ? ` · ${h.changed_by_name}` : ''}${h.id < 0 ? ' · current' : ''}`}</Text>
              </View>
            )) : null}
          </>
        )}
      </ScrollView>
      {toast}
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  muted: { color: colors.muted, fontSize: 12, marginBottom: spacing.sm },
  docTitle: { color: colors.text, fontFamily: font.mono, fontSize: 18, fontWeight: '700', marginBottom: spacing.xs },
  body: { color: colors.text, fontSize: 15, marginVertical: spacing.md },
  card: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, padding: spacing.md, marginBottom: spacing.sm, borderRadius: 6 },
  hTitle: { color: colors.text, fontFamily: font.mono, marginBottom: spacing.xs },
});

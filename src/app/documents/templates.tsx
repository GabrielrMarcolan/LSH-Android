import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../notify/useRequireSession';
import { useDocuments } from '../../store/documents';
import { Toast } from '../../ui/Toast';
import { EmptyState, LoadingState } from '../../ui/States';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Button, Row } from '../../ui/kit';
import { colors, spacing, radius, type } from '../../theme';

export default function TemplatesRoute() {
  const signedIn = useRequireSession('/documents/templates');
  return signedIn ? <TemplatesScreen /> : null;
}

function TemplatesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const canManage = useDocuments((s) => s.canManageTemplates);
  const templates = useDocuments((s) => s.templates);
  const error = useDocuments((s) => s.error);
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => { void useDocuments.getState().loadTemplates(); }, []));
  useEffect(() => () => { useDocuments.getState().clearError(); }, []);

  function confirmDelete(name: string) {
    Alert.alert('DELETE', `Delete template '${name}'?`, [
      { text: 'CANCEL', style: 'cancel' },
      {
        text: 'DELETE', style: 'destructive', onPress: () => {
          void (async () => {
            setBusy(true);
            useDocuments.getState().clearError();
            try { await useDocuments.getState().removeTemplate(name); } catch { /* the server's text is in `error` */ } finally { setBusy(false); }
          })();
        },
      },
    ]);
  }

  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title="TEMPLATES" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl * 3 }} keyboardShouldPersistTaps="handled">
        {!canManage ? <Text style={st.muted}>You cannot manage templates.</Text> : (
          <>
            <Button label="NEW TEMPLATE" onPress={() => router.push('/documents/template-edit' as any)} />
            {templates === null ? <LoadingState text="LOADING THE TEMPLATES..." />
              : templates.length === 0 ? <EmptyState title="No templates." /> : templates.map((t) => (
                <View key={t.name} style={st.card}>
                  <Pressable onPress={() => router.push({ pathname: '/documents/template-edit', params: { name: t.name } } as any)} accessibilityRole="button">
                    <Text style={st.cardText}>{`${t.name} // ${t.doc_type}`}</Text>
                    <Text style={st.muted}>EDIT SELECTED</Text>
                  </Pressable>
                  <Row style={{ marginTop: spacing.sm }}>
                    <Button label="DELETE" kind="danger" onPress={() => confirmDelete(t.name)} disabled={busy} />
                  </Row>
                </View>
              ))}
          </>
        )}
      </ScrollView>
      <Toast error={error} onDismiss={() => useDocuments.getState().clearError()} />
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  muted: { color: colors.muted, fontSize: type.caption },
  card: { backgroundColor: colors.card, padding: spacing.lg, marginBottom: spacing.sm, borderRadius: radius.lg },
  cardText: { color: colors.text, fontWeight: '600', marginBottom: spacing.xs },
});

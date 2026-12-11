import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRequireSession } from '../../notify/useRequireSession';
import { useDocuments } from '../../store/documents';
import { rowLine, stamp } from '../../documents/format';
import { Toast } from '../../ui/Toast';
import { ScreenHeader } from '../../ui/ScreenHeader';
import { Button, Field, Row } from '../../ui/kit';
import { colors, font, spacing } from '../../theme';

const TYPES = ['GENERAL', 'PERSONNEL', 'EXPERIMENT', 'MISSION', 'REPORT'];

export default function DocumentsRoute() {
  const signedIn = useRequireSession('/documents');
  return signedIn ? <DocumentsScreen /> : null;
}

function DocumentsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const list = useDocuments((s) => s.list);
  const canTemplates = useDocuments((s) => s.canManageTemplates);
  const isAdmin = useDocuments((s) => s.isAdmin);
  const typeFilter = useDocuments((s) => s.typeFilter);
  const error = useDocuments((s) => s.error);
  const notice = useDocuments((s) => s.notice);
  const loadError = useDocuments((s) => s.loadError);
  const [q, setQ] = useState(useDocuments.getState().query);

  useFocusEffect(useCallback(() => {
    useDocuments.getState().watchList(true);
    void useDocuments.getState().refresh();
    return () => useDocuments.getState().watchList(false);
  }, []));
  useEffect(() => () => { useDocuments.getState().clearError(); useDocuments.getState().setNotice(null); }, []);

  // search as you type, after a short pause
  useEffect(() => {
    if (q === useDocuments.getState().query) return undefined;
    const t = setTimeout(() => { void useDocuments.getState().setFilter(q, useDocuments.getState().typeFilter); }, 350);
    return () => clearTimeout(t);
  }, [q]);

  const toast = <Toast error={error} notice={notice} onDismiss={() => { useDocuments.getState().clearError(); useDocuments.getState().setNotice(null); }} />;
  return (
    <View style={[st.screen, { paddingTop: insets.top }]}>
      <ScreenHeader title="DOCUMENTOS" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, paddingBottom: insets.bottom + spacing.xl * 3 }} keyboardShouldPersistTaps="handled">
        <Button label="NEW DOCUMENT" onPress={() => router.push('/documents/new')} />
        <Row>
          <View style={{ flex: 1 }}><Button label="FROM TEMPLATE" kind="plain" onPress={() => router.push('/documents/from-template' as any)} /></View>
          {canTemplates ? <View style={{ flex: 1 }}><Button label="TEMPLATES" kind="plain" onPress={() => router.push('/documents/templates' as any)} /></View> : null}
          {isAdmin ? <View style={{ flex: 1 }}><Button label="TRASH" kind="plain" onPress={() => router.push('/documents/trash')} /></View> : null}
        </Row>
        <Field label="Search" value={q} onChangeText={setQ} placeholder="title or text" />
        <Row style={{ flexWrap: 'wrap', marginBottom: spacing.md }}>
          {['', ...TYPES].map((t) => (
            <Pressable key={t || 'all'} onPress={() => void useDocuments.getState().setFilter(q, t)} accessibilityRole="button"
              accessibilityState={{ selected: typeFilter === t }}>
              <Text style={[st.chip, typeFilter === t && st.chipOn]}>{t || 'ALL'}</Text>
            </Pressable>
          ))}
        </Row>
        {loadError && list === null ? (
          <>
            <Text style={st.error}>{loadError}</Text>
            <Button label="RETRY" onPress={() => void useDocuments.getState().refresh()} />
          </>
        ) : list === null ? <Text style={st.muted}>LOADING THE DOCUMENTS...</Text>
          : list.length === 0 ? <Text style={st.muted}>No documents.</Text> : list.map((d) => (
            <Pressable key={d.id} onPress={() => router.push(`/documents/${d.id}`)} accessibilityRole="button" style={st.card}>
              <Text style={st.docTitle}>{d.title}</Text>
              <Text style={st.muted}>{`${rowLine(d)}  ·  ${stamp(d.updated_at)}`}</Text>
            </Pressable>
          ))}
      </ScrollView>
      {toast}
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  muted: { color: colors.muted, fontSize: 12 },
  error: { color: colors.error, marginBottom: spacing.sm },
  card: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.panel, padding: spacing.md, marginBottom: spacing.sm, borderRadius: 6 },
  docTitle: { color: colors.text, fontFamily: font.mono, fontWeight: '700', marginBottom: spacing.xs },
  chip: { color: colors.muted, fontFamily: font.mono, fontSize: 12, borderWidth: 1, borderColor: colors.line, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  chipOn: { color: colors.green, borderColor: colors.green },
});

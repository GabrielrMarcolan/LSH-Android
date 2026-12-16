import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useRequireSession } from '../notify/useRequireSession';
import { RESET_CODE } from '../store/resources';
import { useResearch } from '../store/research';
import type { ResearchNode } from '../api/resources';
import {
  ACTIVE_COLOR, NO_POWER_TEXT, RESEARCH_HINT, WARN_COLOR, canPickPower, choiceLabel, choiceOptions, choiceQuestion, confirmText, costLine,
  groupTrees, isReady, needsChoice, startedText, statusLine, tierLabel, topLine,
} from '../research/format';
import { Toast } from '../ui/Toast';
import { Body, Button, Card, Muted, Row } from '../ui/kit';
import { PushedScreen } from '../ui/PushedScreen';
import { ErrorState, LoadingState } from '../ui/States';
import { colors, radius, spacing, type } from '../theme';

export default function ResearchRoute() {
  const signedIn = useRequireSession('/research');
  return signedIn ? <ResearchScreen /> : null;
}

type Ask = { node: ResearchNode; mode: 'start' | 'pick'; choice?: string };

function ResearchScreen() {
  const router = useRouter();
  const state = useResearch((s) => s.state);
  const error = useResearch((s) => s.error);
  const [notice, setNotice] = useState('');
  const [fail, setFail] = useState('');
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => {
    void useResearch.getState().load();
    return () => useResearch.getState().release();
  }, []));
  useEffect(() => () => { useResearch.getState().clearError(); }, []);

  async function run(a: Ask) {
    const needs = needsChoice(a.node) !== null;
    if (needs && !a.choice) return;
    setNotice('');
    setFail('');
    useResearch.getState().clearError();
    setBusy(true);
    try {
      if (a.mode === 'pick') {
        await useResearch.getState().setChoice(a.node.node_key, a.choice as string);
        setNotice(`POWER PICKED // ${a.node.name}`);
      } else {
        const status = await useResearch.getState().start(a.node.node_key, needs ? a.choice : undefined);
        setNotice(startedText(a.node, status));
      }
      setAsk(null);
    } catch (e) {
      if ((e as { code?: string }).code === RESET_CODE) return;
      if (!useResearch.getState().error) setFail((e as { message?: string }).message || 'Could not do that.');
    } finally {
      setBusy(false);
    }
  }

  const toast = <Toast error={fail || error} notice={notice} onDismiss={() => { setNotice(''); setFail(''); useResearch.getState().clearError(); }} />;
  if (!state) {
    return (
      <View style={{ flex: 1 }}>
        <PushedScreen title="PESQUISA" onBack={() => router.back()}>
          {error ? (
            <ErrorState message={error} onRetry={() => void useResearch.getState().load()} />
          ) : <LoadingState text="LOADING THE RESEARCH..." />}
        </PushedScreen>
      </View>
    );
  }

  const panel = (a: Ask) => {
    const options = choiceOptions(a.node);
    const needs = needsChoice(a.node) !== null;
    return (
      <View style={st.ask}>
        {needs ? (
          <>
            <Text style={{ color: colors.text, marginBottom: spacing.xs }}>{choiceQuestion(a.node)}</Text>
            {options.length === 0 ? <Text style={{ color: WARN_COLOR }}>{NO_POWER_TEXT}</Text> : options.map((o) => (
              <Pressable key={o.value} onPress={() => setAsk({ ...a, choice: o.value })} accessibilityRole="radio" accessibilityState={{ selected: a.choice === o.value }}>
                <Text style={{ color: a.choice === o.value ? colors.accent : colors.text, paddingVertical: spacing.xs }}>
                  {`${a.choice === o.value ? '◉' : '○'} ${o.label}`}
                </Text>
              </Pressable>
            ))}
          </>
        ) : null}
        {a.mode === 'start' ? <Text style={{ color: colors.text, marginTop: spacing.xs }}>{confirmText(a.node, state.ficha)}</Text> : null}
        <Row>
          <View style={{ flex: 1 }}>
            <Button label={a.mode === 'pick' ? 'PICK' : 'UNLOCK'} onPress={() => void run(a)} disabled={busy || (needs && !a.choice)} />
          </View>
          <View style={{ flex: 1 }}><Button label="CANCEL" kind="plain" onPress={() => setAsk(null)} /></View>
        </Row>
      </View>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <PushedScreen title="PESQUISA" onBack={() => router.back()}>
        <Muted>{RESEARCH_HINT}</Muted>
        {/* (a refusal shows once, in the toast) */}
        <Text style={st.top}>{topLine(state)}</Text>

        {groupTrees(state.nodes).map((g) => (
          <View key={g.tree}>
            <Text style={[st.tree, { color: g.color }]}>{g.title}</Text>
            {g.nodes.map((node) => {
              const done = String(node.status).toUpperCase() === 'DONE';
              const active = String(node.status).toUpperCase() === 'ACTIVE';
              const ready = isReady(node);
              const accent = done ? g.color : active ? ACTIVE_COLOR : colors.line;
              const pick = canPickPower(node);
              const open = ask && ask.node.node_key === node.node_key;
              return (
                <Card key={node.node_key} style={[st.node, { borderLeftColor: accent, marginLeft: (Number(node.tier) - 1) * 8 }]}>
                  <Text style={{ color: done || ready ? colors.text : colors.muted, fontWeight: '600' }}>{`${tierLabel(Number(node.tier))} · ${node.name}`}</Text>
                  <Muted>{String(node.effect || '')}</Muted>
                  <Text style={{ color: colors.muted, fontSize: type.small }}>{costLine(node)}</Text>
                  <Text style={{ color: done ? g.color : active ? ACTIVE_COLOR : ready ? colors.accent : WARN_COLOR, fontSize: type.small }}>{statusLine(node)}</Text>
                  {done && node.choice ? <Body>{`CHOICE: ${choiceLabel(node)}`}</Body> : null}
                  {ready ? <Button label="START ▸" onPress={() => setAsk({ node, mode: 'start' })} /> : null}
                  {pick ? <Button label="PICK THE POWER ▸" onPress={() => setAsk({ node, mode: 'pick' })} /> : null}
                  {open ? panel(ask as Ask) : null}
                </Card>
              );
            })}
          </View>
        ))}
        <View style={{ height: 120 }} />
      </PushedScreen>
      {toast}
    </View>
  );
}

const st = StyleSheet.create({
  ask: { marginTop: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.cardHigh },
  top: { color: colors.accent, fontWeight: '600', fontSize: type.body, marginTop: spacing.md },
  tree: { fontSize: type.heading, fontWeight: '600', marginTop: spacing.lg, marginBottom: spacing.sm },
  node: { borderLeftWidth: 3, borderRadius: radius.md, marginBottom: spacing.sm },
});

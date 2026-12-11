import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useRequireSession } from '../../notify/useRequireSession';
import { useGmCatalog } from '../../store/gmCatalog';
import type { NodeForm } from '../../api/gm';
import type { ResearchNode } from '../../api/resources';
import {
  ACTIVE_COLOR, NO_POWER_TEXT, WARN_COLOR, choiceLabel, choiceOptions, choiceQuestion, costLine, groupTrees, isReady, statusLine, tierLabel, topLine,
} from '../../research/format';
import { canGrant, canRevoke, grantNeedsAsk, parseWhole, revokeQuestion } from '../../gm/format';
import { Choices, GmShell, LoadState, st } from '../../gm/Shell';
import { Button, Field, Muted, Row } from '../../ui/kit';
import { colors, font, spacing } from '../../theme';

export default function GmResearchRoute() {
  const signedIn = useRequireSession('/gm/research');
  return signedIn ? <GmResearchScreen /> : null;
}

type Ask = { node: ResearchNode; mode: 'grant' | 'edit'; choice?: string };

function GmResearchScreen() {
  const operators = useGmCatalog((s) => s.operators);
  const research = useGmCatalog((s) => s.research);
  const nodeForm = useGmCatalog((s) => s.nodeForm);
  const loadError = useGmCatalog((s) => s.loadError);
  const [userId, setUserId] = useState<number | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => { void useGmCatalog.getState().loadOperators(); }, []));
  useEffect(() => () => { useGmCatalog.getState().clearResearch(); useGmCatalog.getState().clearError(); }, []);

  function pick(id: number) {
    setAsk(null);
    useGmCatalog.getState().clearResearch();
    useGmCatalog.getState().clearError();
    setUserId(id);
    void useGmCatalog.getState().loadResearch(id);
  }

  async function run(fn: () => Promise<void>, done = true) {
    setBusy(true);
    useGmCatalog.getState().clearError();
    try { await fn(); if (done) setAsk(null); } catch { /* the store shows the server's text */ } finally { setBusy(false); }
  }

  function confirmRevoke(node: ResearchNode) {
    Alert.alert('REVOKE', revokeQuestion(node.name), [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'REVOKE', style: 'destructive', onPress: () => { void run(() => useGmCatalog.getState().revoke(userId as number, node.node_key)); } },
    ]);
  }

  function grant(node: ResearchNode) {
    if (grantNeedsAsk(node)) setAsk({ node, mode: 'grant' });     // (the choice is asked first, from the server's options)
    else void run(() => useGmCatalog.getState().grant(userId as number, node.node_key));
  }

  const state = research && research.userId === userId ? research.state : null;
  const nodeOf = (n: ResearchNode) => ask && ask.node.node_key === n.node_key ? ask : null;

  return (
    <GmShell title="RESEARCH (GM)">
      {operators === null ? <LoadState loadError={loadError} retry={() => void useGmCatalog.getState().loadOperators()} what="THE OPERATORS" /> : (
        <Choices<number | null> label="OPERATOR" options={operators.map((u) => ({ value: u.id, label: u.display_name }))} value={userId} onPick={(v) => v !== null && pick(v)} />
      )}
      {userId !== null && !state ? <LoadState loadError={loadError} retry={() => pick(userId)} what="THE RESEARCH" /> : null}
      {state ? (
        <View>
          <Text style={{ color: colors.green, fontFamily: font.mono, fontWeight: '700' }}>{topLine(state)}</Text>
          {groupTrees(state.nodes).map((g) => (
            <View key={g.tree}>
              <Text style={{ color: g.color, fontFamily: font.mono, fontWeight: '700', marginTop: spacing.lg, marginBottom: spacing.sm }}>{g.title}</Text>
              {g.nodes.map((node) => {
                const done = String(node.status).toUpperCase() === 'DONE';
                const active = String(node.status).toUpperCase() === 'ACTIVE';
                const a = nodeOf(node);
                return (
                  <View key={node.node_key} style={{ borderLeftWidth: 3, borderLeftColor: done ? g.color : active ? ACTIVE_COLOR : colors.line, paddingLeft: spacing.sm, marginLeft: (Number(node.tier) - 1) * 8, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.line }}>
                    <Text style={{ color: done || isReady(node) ? colors.text : colors.muted, fontWeight: '700' }}>{`${tierLabel(Number(node.tier))} · ${node.name}`}</Text>
                    <Muted>{String(node.effect || '')}</Muted>
                    <Text style={{ color: colors.muted, fontFamily: font.mono }}>{costLine(node)}</Text>
                    <Text style={{ color: done ? g.color : active ? ACTIVE_COLOR : WARN_COLOR, fontFamily: font.mono }}>{statusLine(node)}</Text>
                    {done && node.choice ? <Text style={st.muted}>{`CHOICE: ${choiceLabel(node)}`}</Text> : null}
                    <Row>
                      {canGrant(node) ? <View style={{ flex: 1 }}><Button label="GRANT" onPress={() => grant(node)} disabled={busy} /></View> : null}
                      {canRevoke(node) ? <View style={{ flex: 1 }}><Button label="REVOKE" kind="danger" onPress={() => confirmRevoke(node)} disabled={busy} /></View> : null}
                      <View style={{ flex: 1 }}><Button label="EDIT" kind="plain" onPress={() => setAsk({ node, mode: 'edit' })} /></View>
                    </Row>
                    {a?.mode === 'grant' ? (
                      <View style={st.card}>
                        <Text style={{ color: colors.text, marginBottom: spacing.xs }}>{choiceQuestion(node)}</Text>
                        {choiceOptions(node).length === 0 ? <Text style={{ color: WARN_COLOR }}>{NO_POWER_TEXT}</Text> : choiceOptions(node).map((o) => (
                          <Pressable key={o.value} onPress={() => setAsk({ ...a, choice: o.value })} accessibilityRole="radio" accessibilityState={{ selected: a.choice === o.value }}>
                            <Text style={{ color: a.choice === o.value ? colors.green : colors.text, fontFamily: font.mono, paddingVertical: spacing.xs }}>{`${a.choice === o.value ? '◉' : '○'} ${o.label}`}</Text>
                          </Pressable>
                        ))}
                        <Row>
                          <View style={{ flex: 1 }}><Button label="GRANT" disabled={busy || !a.choice} onPress={() => void run(() => useGmCatalog.getState().grant(userId as number, node.node_key, a.choice))} /></View>
                          <View style={{ flex: 1 }}><Button label="CANCEL" kind="plain" onPress={() => setAsk(null)} /></View>
                        </Row>
                      </View>
                    ) : null}
                    {a?.mode === 'edit' && nodeForm ? (
                      <NodeEdit node={node} form={nodeForm} busy={busy} onCancel={() => setAsk(null)}
                        onSave={(name, effect, cost, attr) => void run(() => useGmCatalog.getState().saveNode(userId as number, node.node_key, name, effect, cost, attr))} />
                    ) : null}
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      ) : null}
    </GmShell>
  );
}

function NodeEdit({ node, form, busy, onSave, onCancel }: {
  node: ResearchNode; form: NodeForm; busy: boolean; onSave: (name: string, effect: string, cost: number, attr: string) => void; onCancel: () => void;
}) {
  const [name, setName] = useState(node.name);
  const [effect, setEffect] = useState(String(node.effect ?? ''));
  const [cost, setCost] = useState(String(node.data_cost ?? 0));
  const [attr, setAttr] = useState(String(node.attr_cost ?? ''));
  const n = parseWhole(cost);
  return (
    <View style={st.card}>
      <Field label="NAME" value={name} onChangeText={setName} autoCapitalize="words" />
      <Field label="PERK TEXT" value={effect} onChangeText={setEffect} autoCapitalize="sentences" multiline />
      <Field label={`DATA COST (${form.cost_range[0]} to ${form.cost_range[1]}${form.cost_suffix})`} value={cost} onChangeText={setCost} />
      <Choices label="ALSO COSTS" options={form.attr_costs.map((a) => ({ value: a.key, label: a.label }))} value={attr} onPick={setAttr} />
      <Row>
        <View style={{ flex: 1 }}><Button label="SAVE" disabled={busy || n === undefined} onPress={() => onSave(name, effect, n as number, attr)} /></View>
        <View style={{ flex: 1 }}><Button label="CANCEL" kind="plain" onPress={onCancel} /></View>
      </Row>
    </View>
  );
}

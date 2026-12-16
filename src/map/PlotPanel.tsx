// The panel under the map: the selected plot's card (server fields only), the action picker from `map_actions`
// and PERFORM ACTION. DEFEND asks "Did the defense succeed?" like the PC.
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ManualRecon, MapPlot } from '../api/map';
import { Button, Card, Row, SectionLabel } from '../ui/kit';
import { EmptyState } from '../ui/States';
import { colors, radius, spacing, type } from '../theme';
import { actionOptions, needsPlot, plotInfo, SELECT_PLOT } from './format';

export function PlotPanel({ plot, actions, recon, busy, onPerform, onNotice }: {
  plot: MapPlot | null; actions: any; recon: ManualRecon | null | undefined; busy: boolean;
  onPerform: (code: string, plotId: number | undefined, success?: boolean) => void; onNotice: (text: string) => void;
}) {
  const [code, setCode] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const plotId = plot ? plot.id : null;
  useEffect(() => { setCode(null); setAsking(false); }, [plotId]);
  const options = actionOptions(actions, recon, plot ? plot.id : null);
  const chosen = options.find((o) => o.code === code && o.enabled) ?? null;
  const info = plot ? plotInfo(plot, recon) : null;

  function perform() {
    if (!chosen) return;
    if (needsPlot(chosen.code) && !plot) { onNotice(SELECT_PLOT); return; }
    if (chosen.code === 'defend') { setAsking(true); return; }
    onPerform(chosen.code, needsPlot(chosen.code) && plot ? plot.id : undefined);
  }

  return (
    <ScrollView style={st.panel} contentContainerStyle={st.content} keyboardShouldPersistTaps="handled">
      {info ? (
        <Card>
          <Text style={st.plotName}>{info.name} <Text style={st.plotId}>#{info.id}</Text></Text>
          <Text style={[st.owner, { color: info.ownerColor }]}>■ {info.owner}</Text>
          {info.sections.map((s) => (
            <View key={s.heading} style={st.section}>
              <SectionLabel>{s.heading}</SectionLabel>
              {s.status ? <Text style={{ color: s.status.color, fontWeight: '700' }}>{s.status.text}</Text> : null}
              {s.rows?.map(([k, v]) => (
                <Text key={k} style={st.rowText}><Text style={{ color: colors.muted }}>{k}  </Text>{v}</Text>
              ))}
              {s.text ? <Text style={st.rowText}>{s.text}</Text> : null}
            </View>
          ))}
        </Card>
      ) : <EmptyState title="Tap a territory on the map to see its details." />}

      <SectionLabel>ACTION</SectionLabel>
      <Card style={st.actions}>
        {options.map((o, i) => {
          const on = o.code === code && o.enabled;
          return (
            <Pressable key={o.code} disabled={!o.enabled} onPress={() => setCode(o.code)} accessibilityRole="radio" accessibilityState={{ selected: on, disabled: !o.enabled }}
              style={[st.option, i > 0 && st.optionLine, { opacity: o.enabled ? 1 : 0.55 }]}>
              <Text style={[st.optionText, on && { color: colors.accent, fontWeight: '600' }]}>{on ? '● ' : '○ '}{o.label}</Text>
              {!o.enabled && o.reason ? <Text style={st.reason}>{o.reason}</Text> : null}
            </Pressable>
          );
        })}
      </Card>
      <Button label="PERFORM ACTION" onPress={perform} disabled={!chosen || busy} />

      <Modal transparent visible={asking} animationType="fade" onRequestClose={() => setAsking(false)}>
        <View style={st.scrim}>
          <View style={st.dialog}>
            <Text style={st.dialogTitle}>DEFENSE RESULT</Text>
            <Text style={st.dialogBody}>Did the defense succeed?</Text>
            <Row>
              <View style={{ flex: 1 }}><Button label="YES" onPress={() => { setAsking(false); if (plot) onPerform('defend', plot.id, true); }} /></View>
              <View style={{ flex: 1 }}><Button label="NO" kind="danger" onPress={() => { setAsking(false); if (plot) onPerform('defend', plot.id, false); }} /></View>
            </Row>
            <Button label="CANCEL" kind="plain" onPress={() => setAsking(false)} />
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  panel: { backgroundColor: colors.bg },
  content: { padding: spacing.lg },
  plotName: { color: colors.text, fontSize: type.heading, fontWeight: '600' },
  plotId: { color: colors.muted, fontSize: type.caption },
  owner: { fontWeight: '600', marginTop: 2 },
  section: { marginTop: spacing.xs },
  rowText: { color: colors.text, fontSize: type.small },
  actions: { paddingVertical: spacing.xs },
  option: { minHeight: 44, justifyContent: 'center', paddingVertical: spacing.sm },
  optionLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  optionText: { color: colors.text, fontSize: type.body },
  reason: { color: colors.warning, fontSize: type.small, marginTop: 2 },
  scrim: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: spacing.xl },
  dialog: { backgroundColor: colors.card, borderRadius: radius.lg, padding: spacing.lg },
  dialogTitle: { color: colors.text, fontSize: type.heading, fontWeight: '600', marginBottom: spacing.sm },
  dialogBody: { color: colors.text, fontSize: type.body, marginBottom: spacing.lg },
});

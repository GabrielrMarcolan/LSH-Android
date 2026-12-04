// The panel under the map: the selected plot's card (server fields only), the action picker from `map_actions`
// and PERFORM ACTION. DEFEND asks "Did the defense succeed?" like the PC.
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import type { ManualRecon, MapPlot } from '../api/map';
import { Button, Row } from '../ui/kit';
import { colors, font, spacing } from '../theme';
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
    <ScrollView style={{ backgroundColor: colors.panel, borderTopWidth: 1, borderTopColor: colors.line }} contentContainerStyle={{ padding: spacing.md }} keyboardShouldPersistTaps="handled">
      {info ? (
        <View style={{ marginBottom: spacing.md }}>
          <Text style={{ color: colors.green, fontFamily: font.mono, fontSize: 16, fontWeight: '700' }}>{info.name} <Text style={{ color: colors.muted, fontSize: 11 }}>#{info.id}</Text></Text>
          <Text style={{ color: info.ownerColor, fontFamily: font.mono, fontWeight: '700', marginTop: 2 }}>■ {info.owner}</Text>
          {info.sections.map((s) => (
            <View key={s.heading} style={{ marginTop: spacing.sm }}>
              <Text style={{ color: colors.muted, fontFamily: font.mono, fontSize: 10, fontWeight: '700' }}>{s.heading}</Text>
              {s.status ? <Text style={{ color: s.status.color, fontWeight: '700' }}>{s.status.text}</Text> : null}
              {s.rows?.map(([k, v]) => (
                <Text key={k} style={{ color: colors.text, fontSize: 13 }}><Text style={{ color: colors.muted }}>{k}  </Text>{v}</Text>
              ))}
              {s.text ? <Text style={{ color: colors.text, fontSize: 13 }}>{s.text}</Text> : null}
            </View>
          ))}
        </View>
      ) : <Text style={{ color: colors.muted, marginBottom: spacing.sm }}>Tap a territory on the map to see its details.</Text>}

      <Text style={{ color: colors.muted, fontFamily: font.mono, fontSize: 10, fontWeight: '700', marginBottom: spacing.xs }}>ACTION</Text>
      {options.map((o) => {
        const on = o.code === code && o.enabled;
        return (
          <Pressable key={o.code} disabled={!o.enabled} onPress={() => setCode(o.code)} accessibilityRole="radio" accessibilityState={{ selected: on, disabled: !o.enabled }}
            style={{ borderWidth: 1, borderColor: on ? colors.green : colors.line, borderRadius: 6, padding: spacing.sm, marginBottom: spacing.xs, opacity: o.enabled ? 1 : 0.55 }}>
            <Text style={{ color: on ? colors.green : colors.text, fontFamily: font.mono, fontWeight: '700', fontSize: 13 }}>{on ? '● ' : '○ '}{o.label}</Text>
            {!o.enabled && o.reason ? <Text style={{ color: colors.amber, fontSize: 12, marginTop: 2 }}>{o.reason}</Text> : null}
          </Pressable>
        );
      })}
      <View style={{ marginTop: spacing.sm }}>
        <Button label="PERFORM ACTION" onPress={perform} disabled={!chosen || busy} />
      </View>

      <Modal transparent visible={asking} animationType="fade" onRequestClose={() => setAsking(false)}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: spacing.xl }}>
          <View style={{ backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, borderRadius: 8, padding: spacing.lg }}>
            <Text style={{ color: colors.green, fontFamily: font.mono, fontWeight: '700', fontSize: 16, marginBottom: spacing.sm }}>DEFENSE RESULT</Text>
            <Text style={{ color: colors.text, marginBottom: spacing.lg }}>Did the defense succeed?</Text>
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

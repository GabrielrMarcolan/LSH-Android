// The Mapa tab for the GM (admin): GM VIEW (every plot, real owners, missions) or VIEW AS PLAYER, FIND, DRAW a new
// territory / EDIT its BOUNDARY by tapping points on the map, UNDO of the last changes, MAP IMAGE, and the plot's
// panel. The server validates everything (a boundary under 3 points or off the map is refused with its message).
import React, { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useMap } from '../store/map';
import { useGmMap } from '../store/gmMap';
import { MapCanvas } from './MapCanvas';
import { Chip, GmPlotSheet } from './GmPlotSheet';
import { addPoint, findPlots, undoLabel } from './gm';
import { pickMapImage } from './pickMapImage';
import { Title } from '../ui/kit';
import { Toast } from '../ui/Toast';
import { colors, font, spacing } from '../theme';

type Draw = { plotId: number | null; points: number[][] };

export function GmMapScreen() {
  const router = useRouter();
  const imageUri = useMap((s) => s.imageUri);
  const map = useGmMap((s) => s.map);
  const view = useGmMap((s) => s.view);
  const player = useGmMap((s) => s.player);
  const detail = useGmMap((s) => s.detail);
  const detailId = useGmMap((s) => s.detailId);
  const undo = useGmMap((s) => s.undo);
  const error = useGmMap((s) => s.error);
  const notice = useGmMap((s) => s.notice);
  const loadError = useGmMap((s) => s.loadError);
  const [busy, setBusy] = useState(false);
  const [draw, setDraw] = useState<Draw | null>(null);
  const [find, setFind] = useState<string | null>(null);

  // (the cached map image comes from the player store; the GM's plots from the GM store)
  useFocusEffect(useCallback(() => {
    void useGmMap.getState().loadMap();
    void useMap.getState().loadMap();
    return () => { useGmMap.getState().watchMap(false); void useGmMap.getState().openPlot(null); useMap.getState().release(['map', 'history']); };
  }, []));

  // The store's write() keeps every failure in `error` (the Toast); the screen only stops the busy state.
  async function run<T>(call: () => Promise<T>, after?: (r: T) => void): Promise<boolean> {
    setBusy(true);
    try { after?.(await call()); return true; } catch { return false; } finally { setBusy(false); }
  }
  const store = useGmMap.getState;
  const dismiss = () => { store().clearError(); store().setNotice(null); };

  async function pickImage() {
    setBusy(true);
    try {
      const b64 = await pickMapImage();
      if (b64) await store().setMapImage(b64);
    } catch (e) {
      if (!store().error || !(e as { code?: string })?.code) useGmMap.setState({ error: (e as Error)?.message || 'Could not read that image.' });
    } finally { setBusy(false); }
  }

  function save() {
    if (!draw) return;
    const done = () => setDraw(null);
    if (draw.plotId === null) void run(() => store().createPlot(draw.points), done);
    else void run(() => store().saveBoundary(draw.plotId as number, draw.points), done);
  }

  const gmPlots = map?.plots ?? [];
  const shown = view === 'gm' ? gmPlots : (player?.plots ?? []);
  const matches = useMemo(() => (find ? findPlots(gmPlots, find) : []), [find, gmPlots]);
  const open = draw === null && detailId !== null && detail !== null && detail.plot.id === detailId;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xs }}>
        <Title>MAPA</Title>
        <Text style={st.muted}>
          {view === 'gm' ? `GM VIEW // ${gmPlots.length} TERRITORIES` : `VIEW AS PLAYER // ${player?.viewer ?? '...'}`}
        </Text>
      </View>
      <ScrollView horizontal style={st.bar} contentContainerStyle={{ gap: spacing.sm, padding: spacing.sm }} keyboardShouldPersistTaps="handled">
        <Chip label="GM VIEW" on={view === 'gm'} onPress={() => { void store().setView('gm'); }} />
        <Chip label="VIEW AS PLAYER" on={view === 'player'} onPress={() => { void store().setView('player'); }} />
        <Chip label="FIND" on={find !== null} disabled={view !== 'gm'} onPress={() => setFind(find === null ? '' : null)} />
        <Chip label="DRAW" on={draw?.plotId === null} disabled={busy || view !== 'gm'} onPress={() => { void store().openPlot(null); setDraw({ plotId: null, points: [] }); }} />
        <Chip label={undoLabel(undo[0]).slice(0, 34)} disabled={busy || undo.length === 0} onPress={() => { void run(() => store().undoLast()); }} />
        <Chip label="MAP IMAGE" disabled={busy} onPress={() => { void pickImage(); }} />
        <Chip label="OPERATIONS" onPress={() => router.push('/gm/operations' as any)} />
      </ScrollView>
      {find !== null ? (
        <View style={st.find}>
          <TextInput value={find} onChangeText={setFind} placeholder="Territory name" placeholderTextColor={colors.muted} autoCapitalize="none" style={st.input} accessibilityLabel="Find territory" />
          <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: spacing.sm, paddingTop: spacing.xs }}>
            {matches.map((p) => <Chip key={p.id} label={String(p.name)} onPress={() => { setFind(null); void store().openPlot(p.id); }} />)}
            {find.trim() && matches.length === 0 ? <Text style={st.muted}>NO TERRITORY WITH THAT NAME</Text> : null}
          </ScrollView>
        </View>
      ) : null}
      {loadError && !map ? <Text style={{ color: colors.error, paddingHorizontal: spacing.lg }}>{loadError}</Text> : null}
      <View style={{ flex: 3, minHeight: 200 }}>
        <MapCanvas
          plots={shown}
          imageUri={imageUri}
          selected={draw ? draw.plotId : detailId}
          onSelect={(id) => { if (view === 'gm') void store().openPlot(id); }}
          onMapTap={draw ? (p) => setDraw({ ...draw, points: addPoint(draw.points, p) }) : undefined}
          draft={draw?.points}
        />
      </View>
      {draw ? (
        <View style={st.drawBar}>
          <Text style={st.muted}>
            {draw.plotId === null ? `NEW TERRITORY (${map?.next_plot_name ?? ''})` : 'NEW BOUNDARY'} // {draw.points.length} POINT{draw.points.length === 1 ? '' : 'S'}. Tap the corners on the map.
          </Text>
          <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: spacing.sm, paddingTop: spacing.xs }}>
            <Chip label="UNDO POINT" disabled={!draw.points.length} onPress={() => setDraw({ ...draw, points: draw.points.slice(0, -1) })} />
            <Chip label="CLEAR" disabled={!draw.points.length} onPress={() => setDraw({ ...draw, points: [] })} />
            <Chip label="SAVE" on disabled={busy || draw.points.length < 3} onPress={save} />
            <Chip label="CANCEL" danger onPress={() => setDraw(null)} />
          </ScrollView>
        </View>
      ) : open && detail ? (
        <View style={{ flex: 2 }}>
          <GmPlotSheet
            detail={detail} allPlots={gmPlots} busy={busy} run={run}
            onClose={() => { void store().openPlot(null); }}
            onEditBoundary={(id) => { void store().openPlot(null); setDraw({ plotId: id, points: [] }); }}
            onBattle={(sid) => router.push(`/gm/battle/${sid}` as any)}
          />
        </View>
      ) : (
        <View style={{ padding: spacing.md }}>
          <Text style={st.muted}>{view === 'gm' ? 'Tap a territory to open its menu.' : 'This is what the players see.'}</Text>
        </View>
      )}
      <Toast error={error} notice={notice} onDismiss={dismiss} />
    </View>
  );
}

const st = StyleSheet.create({
  muted: { color: colors.muted, fontFamily: font.mono, fontSize: 12 },
  bar: { flexGrow: 0, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line, backgroundColor: colors.panel },
  find: { padding: spacing.sm, borderBottomWidth: 1, borderColor: colors.line, backgroundColor: colors.panel },
  input: { color: colors.text, borderWidth: 1, borderColor: colors.line, borderRadius: 6, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, fontFamily: font.mono },
  drawBar: { padding: spacing.sm, borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.panel },
});

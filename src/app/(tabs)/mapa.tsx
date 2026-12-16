import React, { useCallback, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSession } from '../../store/session';
import { RESET_CODE, useMap } from '../../store/map';
import { useRequireSession } from '../../notify/useRequireSession';
import { MapCanvas } from '../../map/MapCanvas';
import { PlotPanel } from '../../map/PlotPanel';
import { OperationPanel } from '../../map/OperationPanel';
import { GmMapScreen } from '../../map/GmMapScreen';
import { balanceLine, onlineCount, operationLine, resultText } from '../../map/format';
import { Card, Title } from '../../ui/kit';
import { ErrorState } from '../../ui/States';
import { Toast } from '../../ui/Toast';
import { actionFailure } from '../../ui/feedback';
import { colors, spacing, type } from '../../theme';

export default function MapaTab() {
  const signedIn = useRequireSession('/mapa');
  const isAdmin = useSession((s) => !!s.current?.user.is_admin);
  if (!signedIn) return null;
  return isAdmin ? <GmMapScreen /> : <PlayerMap />;
}

function PlayerMap() {
  const userId = useSession((s) => s.current?.user.id) ?? -1;
  const map = useMap((s) => s.map);
  const imageUri = useMap((s) => s.imageUri);
  const selectedId = useMap((s) => s.selectedPlotId);
  const history = useMap((s) => s.history);
  const error = useMap((s) => s.error);
  const loadError = useMap((s) => s.loadErrors.map);
  const historyError = useMap((s) => s.loadErrors.history);
  const [notice, setNotice] = useState('');
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false); // (a double tap lands before React re-renders `busy`)
  const [opOpen, setOpOpen] = useState(false);

  useFocusEffect(useCallback(() => {
    void useMap.getState().loadMap();
    return () => useMap.getState().release(['map', 'history']);
  }, []));

  const dismiss = () => { setNotice(''); setFail(''); useMap.getState().clearError(); };
  /** Runs one store call: `ok` is the green text; refusals come through the store's error, anything else as red. */
  async function run(call: () => Promise<unknown>, ok: (r: any) => string): Promise<boolean> {
    if (running.current) return false;
    running.current = true;
    setBusy(true); setNotice(''); setFail('');
    try {
      const r = await call();
      setNotice(ok(r));
      return true;
    } catch (e) {
      setFail(actionFailure(e, !!useMap.getState().error, RESET_CODE));
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  const plots = map?.plots ?? [];
  const selected = plots.find((p) => p.id === selectedId) ?? null;
  const toast = <Toast error={fail || error} notice={notice} onDismiss={dismiss} />;
  const openOperation = () => { setOpOpen(true); void useMap.getState().loadHistory(); };
  const closeOperation = () => { setOpOpen(false); useMap.getState().release(['history']); };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm }}>
        <Title>MAPA</Title>
        {map ? (
          <Pressable onPress={openOperation} accessibilityLabel="OPEN OPERATION">
            <Card style={{ marginBottom: 0 }}>
              <Text style={{ color: colors.accent, fontSize: type.small }}>{balanceLine(map.operation, map.balances, userId)}</Text>
              <Text style={{ color: colors.text, fontSize: type.small, marginTop: 2 }}>
                {operationLine(map.operation)}{map.operation?.present ? `  //  ${onlineCount(map.operation, map.online)} ONLINE` : ''}  ›
              </Text>
            </Card>
          </Pressable>
        ) : null}
      </View>
      {loadError ? (
        <View style={{ paddingHorizontal: spacing.lg }}>
          <ErrorState message={loadError} onRetry={() => { void useMap.getState().loadMap(); }} />
        </View>
      ) : null}
      <View style={{ flex: 3, minHeight: 200 }}>
        <MapCanvas plots={plots} imageUri={imageUri} selected={selectedId} onSelect={(id) => { void useMap.getState().selectPlot(id); }} />
      </View>
      <View style={{ flex: 2 }}>
        <PlotPanel
          plot={selected}
          actions={map?.actions}
          recon={map?.manual_recon}
          busy={busy}
          onNotice={(t) => { setFail(''); setNotice(t); }}
          onPerform={(code, plotId, success) => { void run(
            async () => { const r = await useMap.getState().perform(code as any, plotId, success); return r; },
            (r) => resultText(r.result, r.announced),
          ); }}
        />
      </View>
      <OperationPanel
        visible={opOpen}
        operation={map?.operation ?? null}
        online={map?.online ?? []}
        history={history}
        historyError={historyError}
        busy={busy}
        toast={toast}
        onClose={closeOperation}
        onRetryHistory={() => { void useMap.getState().loadHistory(); }}
        onJoin={(id, text) => run(() => useMap.getState().joinOperation(id, text), () => 'Your request was submitted.')}
        onLeave={() => run(() => useMap.getState().leaveOperation(), () => 'You left the operation.')}
      />
      {opOpen ? null : toast}
    </View>
  );
}

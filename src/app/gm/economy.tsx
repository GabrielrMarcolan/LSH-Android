import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useRequireSession } from '../../notify/useRequireSession';
import { useGmCatalog } from '../../store/gmCatalog';
import type { Balance } from '../../api/gm';
import { Choices, GmShell, LoadState, st } from '../../gm/Shell';
import { Button, Field, Row } from '../../ui/kit';
import { colors, spacing } from '../../theme';

export default function EconomyRoute() {
  const signedIn = useRequireSession('/gm/economy');
  return signedIn ? <EconomyScreen /> : null;
}

function EconomyScreen() {
  const economy = useGmCatalog((s) => s.economy);
  const loadError = useGmCatalog((s) => s.loadError);
  const history = useGmCatalog((s) => s.history);
  const [open, setOpen] = useState<number | null>(null);
  const [currency, setCurrency] = useState('');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => {
    void useGmCatalog.getState().loadEconomy();
    useGmCatalog.getState().watch('economy', true);
    return () => useGmCatalog.getState().watch('economy', false);
  }, []));
  useEffect(() => () => { useGmCatalog.getState().clearHistory(); useGmCatalog.getState().clearError(); }, []);

  async function adjust(b: Balance) {
    setBusy(true);
    useGmCatalog.getState().clearError();
    try {
      await useGmCatalog.getState().adjust(b.id, currency || economy!.currencies[0], amount, reason);
      setAmount('');
      setReason('');
    } catch { /* the store shows the server's text */ } finally { setBusy(false); }
  }

  function toggle(b: Balance) {
    useGmCatalog.getState().clearHistory();
    setAmount('');
    setReason('');
    setOpen(open === b.id ? null : b.id);
  }

  return (
    <GmShell title="ECONOMY">
      {economy === null ? <LoadState loadError={loadError} retry={() => void useGmCatalog.getState().loadEconomy()} what="THE ECONOMY" />
        : economy.balances.length === 0 ? <Text style={st.muted}>No operators.</Text> : economy.balances.map((b) => (
          <View key={b.id} style={st.card}>
            <Pressable onPress={() => toggle(b)} accessibilityRole="button">
              <Text style={st.name}>{`${b.display_name}  ·  ${b.credit_grade}`}</Text>
              <Text style={st.muted}>{`RESOURCES ${b.resources_balance}  ·  DATA ${b.data_balance}`}</Text>
            </Pressable>
            {open === b.id ? (
              <View style={{ marginTop: spacing.sm }}>
                <Choices label="CURRENCY" options={economy.currencies.map((c) => ({ value: c, label: c }))} value={currency || economy.currencies[0]} onPick={setCurrency} />
                <Field label={`AMOUNT (${economy.range[0]} to ${economy.range[1]}, negative takes away)`} value={amount} onChangeText={setAmount} />
                <Field label="REASON" value={reason} onChangeText={setReason} autoCapitalize="sentences" />
                <Button label="ADJUST" onPress={() => void adjust(b)} disabled={busy} />
                <Button label="HISTORY" kind="plain" onPress={() => void useGmCatalog.getState().loadHistory(b.id)} />
                {history?.userId === b.id ? (history.rows.length === 0 ? <Text style={st.muted}>No movements.</Text> : history.rows.map((h) => (
                  <Row key={h.id} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <Text style={{ color: h.amount < 0 ? colors.error : colors.accent, flex: 1 }}>{`${h.amount > 0 ? '+' : ''}${h.amount} ${h.currency}  ·  ${h.reason}`}</Text>
                    <Text style={st.muted}>{h.created_at}</Text>
                  </Row>
                ))) : null}
              </View>
            ) : null}
          </View>
        ))}
    </GmShell>
  );
}

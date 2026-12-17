import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useRequireSession } from '../notify/useRequireSession';
import { useSession } from '../store/session';
import { RESET_CODE, useResources } from '../store/resources';
import {
  NOT_ENOUGH, applyStandardText, arsenalTitle, balanceLine, buyDisabled, buyForOptions, buyLabel, buyQuestion, buyResultText,
  cartDetail, cartLinePrice, cartTotalLine, detailLine, historyLine, isActive, priceText, roman, saveStandardText, slotsLine,
  standardStatus,
} from '../arsenal/format';
import { actionFailure } from '../ui/feedback';
import { ItemIcon } from '../ui/ItemIcon';
import { rowIconKey } from '../ui/icons';
import { Toast } from '../ui/Toast';
import { Body, Button, Card, Muted, Row, SectionLabel } from '../ui/kit';
import { PushedScreen } from '../ui/PushedScreen';
import { ErrorState, LoadingState } from '../ui/States';
import { colors, spacing } from '../theme';

export default function ArsenalRoute() {
  const signedIn = useRequireSession('/arsenal');
  return signedIn ? <ArsenalScreen /> : null;
}

function Heading({ children }: { children: string }) {
  return <SectionLabel>{children}</SectionLabel>;
}

function ArsenalScreen() {
  const router = useRouter();
  const admin = useSession((s) => s.current?.user.is_admin) ?? false;
  const data = useResources((s) => s.arsenal);
  const history = useResources((s) => s.history);
  const error = useResources((s) => s.error);
  const loadErrors = useResources((s) => s.loadErrors);
  const [notice, setNotice] = useState('');
  const [fail, setFail] = useState('');
  const [picked, setPicked] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => {
    void useResources.getState().loadArsenal();
    void useResources.getState().loadHistory();
    // out of focus: a `resources` event no longer re-reads the arsenal (focus reloads it)
    return () => useResources.getState().release(['arsenal', 'history']);
  }, []));
  useEffect(() => () => { useResources.getState().clearError(); }, []);

  /** Runs one action; a refusal is in the store's `error`, a reset (sign-out) is ignored, any other failure
   *  (unreachable, timeout, 500) is red too: it never looks like a success. */
  async function act<T>(run: () => Promise<T>): Promise<T | undefined> {
    setNotice('');
    setFail('');
    useResources.getState().clearError();
    try {
      return await run();
    } catch (e) {
      setFail(actionFailure(e, !!useResources.getState().error, RESET_CODE));
      return undefined;
    }
  }

  function retry() {
    useResources.getState().clearError();
    void useResources.getState().loadArsenal();
    void useResources.getState().loadHistory();
  }

  const toast = <Toast error={fail || error} notice={notice} onDismiss={() => { setNotice(''); setFail(''); useResources.getState().clearError(); }} />;

  if (!data) {
    return (
      <View style={{ flex: 1 }}>
      <PushedScreen title="ARSENAL & RECURSOS" onBack={() => router.back()}>
        {loadErrors.arsenal ? (
          <ErrorState message={loadErrors.arsenal} onRetry={retry} />
        ) : <LoadingState text="LOADING THE ARSENAL..." />}
      </PushedScreen>
      {toast}
      </View>
    );
  }

  const { offer, cart, cart_total: total, cart_short: short, standard, standard_total: stdTotal, limits, fichas } = data;
  const options = buyForOptions(fichas);
  const target = options.find((o) => o.id === picked) ?? options[0];
  const empty = cart.length === 0;
  const categories: string[] = [];
  for (const it of offer.items) {
    const c = String(it.category || 'UTILIDADES').toUpperCase();
    if (!categories.includes(c)) categories.push(c);
  }
  const slots = slotsLine(limits, admin);

  function confirmBuy() {
    Alert.alert('Buy', buyQuestion(total, target.label), [
      { text: 'CANCEL', style: 'cancel' },
      {
        text: 'BUY', onPress: () => {
          void (async () => {
            setBusy(true);
            const r = await act(() => useResources.getState().buy(target.id));
            setBusy(false);
            if (r) setNotice(buyResultText(r));
          })();
        },
      },
    ]);
  }

  const run = (fn: () => Promise<unknown>, done?: (r: any) => string) => void (async () => {
    const r = await act(fn);
    if (r !== undefined && done) setNotice(done(r));
  })();

  return (
    <View style={{ flex: 1 }}>
    <PushedScreen title="ARSENAL & RECURSOS" onBack={() => router.back()}>
      <Body>{balanceLine(offer.grade, offer.resources, offer.data)}</Body>

      <Heading>MY LOADOUT (THE CART)</Heading>
      <Muted>Adding and removing is free: nothing is paid until BUY. BUY pays the total, puts the items in the ficha's INVENTÁRIO (they go to battle with it) and empties the cart.</Muted>
      {cart.map((row) => {
        const id = (row.id ?? row.item_id) as number;
        const q = Number(row.quantity) || 0;
        return (
          <Card key={id}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ marginRight: spacing.sm }}><ItemIcon iconKey={rowIconKey(row)} category={row.category} size={32} inactive={!isActive(row.active)} /></View>
              <Text style={{ color: colors.text, flex: 1 }}>{`${roman(Number(row.tier) || 1)}  ${row.name}${q > 1 ? `  ×${q}` : ''}`}</Text>
              <Text style={{ color: colors.warning, marginHorizontal: spacing.xs }}>{cartLinePrice(row)}</Text>
              <View style={{ minWidth: 56 }}><Button small label="−" onPress={() => run(() => useResources.getState().cartRemove(id))} /></View>
              <View style={{ minWidth: 56 }}><Button small label="+" onPress={() => run(() => useResources.getState().cartAdd(id))} /></View>
            </Row>
            <Muted>{cartDetail(row)}</Muted>
          </Card>
        );
      })}
      <Body>{cartTotalLine(total, offer.resources, offer.data, empty)}</Body>
      {short && !empty ? <Text style={{ color: colors.error, fontWeight: '600', marginBottom: spacing.sm }}>{NOT_ENOUGH}</Text> : null}
      <SectionLabel>BUY FOR</SectionLabel>
      {options.map((o) => (
        <Pressable key={o.id} onPress={() => setPicked(o.id)} accessibilityRole="radio" accessibilityState={{ selected: o.id === target.id }}>
          <Text style={{ color: o.id === target.id ? colors.accent : colors.text, paddingVertical: spacing.xs }}>
            {`${o.id === target.id ? '◉' : '○'} ${o.label}`}
          </Text>
        </Pressable>
      ))}
      <Button label={buyLabel(total, empty)} onPress={confirmBuy} disabled={buyDisabled(empty, short, busy)} />
      <Button label="EMPTY CART" kind="plain" onPress={() => run(() => useResources.getState().cartClear())} disabled={empty} />
      <Button label="SAVE THE CART AS MY STANDARD LOADOUT" kind="plain" onPress={() => run(() => useResources.getState().standardSave(), saveStandardText)} />
      <Button label="PUT MY STANDARD LOADOUT IN THE CART" kind="plain" onPress={() => run(() => useResources.getState().standardApply(), applyStandardText)} />
      <Muted>{standardStatus(standard, stdTotal)}</Muted>
      {slots ? <Muted>{slots}</Muted> : null}

      <Heading>AVAILABLE ARSENAL</Heading>
      {categories.map((c) => (
        <View key={c}>
          <SectionLabel>{c}</SectionLabel>
          {offer.items.filter((it) => String(it.category || 'UTILIDADES').toUpperCase() === c).map((it) => (
            <Card key={it.id} style={{ opacity: it.locked ? 0.55 : 1 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ marginRight: spacing.sm }}><ItemIcon iconKey={rowIconKey(it)} category={c} inactive={!isActive(it.active)} /></View>
                <Text style={{ color: colors.text, flex: 1, fontWeight: '600' }}>{arsenalTitle(it)}</Text>
                <Text style={{ color: colors.warning }}>{priceText(it.resource_cost, it.data_cost)}</Text>
              </Row>
              {it.effect ? <Text style={{ color: colors.accent }}>{String(it.effect)}</Text> : null}
              {it.description ? <Muted>{String(it.description)}</Muted> : null}
              <Muted>{detailLine(it, admin)}</Muted>
              <Button label="ADD TO CART" onPress={() => run(() => useResources.getState().cartAdd(it.id))} disabled={!!it.locked || !isActive(it.active)} />
            </Card>
          ))}
        </View>
      ))}

      <Heading>ECONOMY HISTORY</Heading>
      {loadErrors.history ? (
        <ErrorState message={loadErrors.history} onRetry={retry} />
      ) : history === null ? <LoadingState text="LOADING..." />
        : history.length === 0 ? <Muted>NOTHING YET</Muted>
          : history.map((h, i) => <Muted key={h.id ?? i}>{historyLine(h)}</Muted>)}
      <View style={{ height: 120 }} />
    </PushedScreen>
    {toast}
    </View>
  );
}

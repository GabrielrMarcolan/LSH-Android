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
import { Body, Button, Muted, Row, Screen, Title } from '../ui/kit';
import { colors, font, spacing } from '../theme';

export default function ArsenalRoute() {
  const signedIn = useRequireSession('/arsenal');
  return signedIn ? <ArsenalScreen /> : null;
}

function Heading({ children }: { children: React.ReactNode }) {
  return <Text style={{ color: colors.green, fontFamily: font.mono, fontWeight: '700', marginTop: spacing.lg, marginBottom: spacing.sm }}>{children}</Text>;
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

  const header = (
    <>
      <Row style={{ justifyContent: 'space-between' }}>
        <Title>ARSENAL & RECURSOS</Title>
        <Pressable onPress={() => router.back()} accessibilityRole="button"><Text style={{ color: colors.muted, fontFamily: font.mono }}>BACK</Text></Pressable>
      </Row>
    </>
  );

  const toast = <Toast error={fail || error} notice={notice} onDismiss={() => { setNotice(''); setFail(''); useResources.getState().clearError(); }} />;

  if (!data) {
    return (
      <View style={{ flex: 1 }}>
      <Screen>
        {header}
        {loadErrors.arsenal ? (
          <>
            <Text style={{ color: colors.error, marginBottom: spacing.sm }}>{loadErrors.arsenal}</Text>
            <Button label="RETRY" onPress={retry} />
          </>
        ) : <Muted>LOADING THE ARSENAL...</Muted>}
      </Screen>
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
    <Screen>
      {header}
      <Body>{balanceLine(offer.grade, offer.resources, offer.data)}</Body>

      <Heading>MY LOADOUT (THE CART)</Heading>
      <Muted>Adding and removing is free: nothing is paid until BUY. BUY pays the total, puts the items in the ficha's INVENTÁRIO (they go to battle with it) and empties the cart.</Muted>
      {cart.map((row) => {
        const id = (row.id ?? row.item_id) as number;
        const q = Number(row.quantity) || 0;
        return (
          <View key={id} style={{ borderBottomWidth: 1, borderBottomColor: colors.line, paddingVertical: spacing.sm }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ marginRight: spacing.sm }}><ItemIcon iconKey={rowIconKey(row)} category={row.category} size={32} inactive={!isActive(row.active)} /></View>
              <Text style={{ color: colors.text, flex: 1 }}>{`${roman(Number(row.tier) || 1)}  ${row.name}${q > 1 ? `  ×${q}` : ''}`}</Text>
              <Text style={{ color: colors.amber, fontFamily: font.mono, marginHorizontal: spacing.xs }}>{cartLinePrice(row)}</Text>
              <View style={{ width: 56 }}><Button label="−" onPress={() => run(() => useResources.getState().cartRemove(id))} /></View>
              <View style={{ width: 56 }}><Button label="+" onPress={() => run(() => useResources.getState().cartAdd(id))} /></View>
            </Row>
            <Muted>{cartDetail(row)}</Muted>
          </View>
        );
      })}
      <Body>{cartTotalLine(total, offer.resources, offer.data, empty)}</Body>
      {short && !empty ? <Text style={{ color: colors.error, fontWeight: '700', marginBottom: spacing.sm }}>{NOT_ENOUGH}</Text> : null}
      <Text style={{ color: colors.muted, fontFamily: font.mono, marginBottom: spacing.xs }}>BUY FOR</Text>
      {options.map((o) => (
        <Pressable key={o.id} onPress={() => setPicked(o.id)} accessibilityRole="radio" accessibilityState={{ selected: o.id === target.id }}>
          <Text style={{ color: o.id === target.id ? colors.green : colors.text, fontFamily: font.mono, paddingVertical: spacing.xs }}>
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
          <Text style={{ color: colors.amber, fontFamily: font.mono, marginTop: spacing.sm, marginBottom: spacing.xs }}>{c}</Text>
          {offer.items.filter((it) => String(it.category || 'UTILIDADES').toUpperCase() === c).map((it) => (
            <View key={it.id} style={{ borderBottomWidth: 1, borderBottomColor: colors.line, paddingVertical: spacing.sm, opacity: it.locked ? 0.55 : 1 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ marginRight: spacing.sm }}><ItemIcon iconKey={rowIconKey(it)} category={c} inactive={!isActive(it.active)} /></View>
                <Text style={{ color: colors.text, flex: 1, fontWeight: '700' }}>{arsenalTitle(it)}</Text>
                <Text style={{ color: colors.amber, fontFamily: font.mono }}>{priceText(it.resource_cost, it.data_cost)}</Text>
              </Row>
              {it.effect ? <Text style={{ color: colors.green, fontFamily: font.mono }}>{String(it.effect)}</Text> : null}
              {it.description ? <Muted>{String(it.description)}</Muted> : null}
              <Muted>{detailLine(it, admin)}</Muted>
              <Button label="ADD TO CART" onPress={() => run(() => useResources.getState().cartAdd(it.id))} disabled={!!it.locked || !isActive(it.active)} />
            </View>
          ))}
        </View>
      ))}

      <Heading>ECONOMY HISTORY</Heading>
      {loadErrors.history ? (
        <>
          <Text style={{ color: colors.error, marginBottom: spacing.sm }}>{loadErrors.history}</Text>
          <Button label="RETRY" onPress={retry} />
        </>
      ) : history === null ? <Muted>LOADING...</Muted>
        : history.length === 0 ? <Muted>NOTHING YET</Muted>
          : history.map((h, i) => <Muted key={h.id ?? i}>{historyLine(h)}</Muted>)}
      <View style={{ height: 120 }} />
    </Screen>
    {toast}
    </View>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useRequireSession } from '../../notify/useRequireSession';
import { useGmCatalog } from '../../store/gmCatalog';
import { deleteItemQuestion, itemLine, parseLimit } from '../../gm/format';
import { Choices, GmShell, LoadState, st } from '../../gm/Shell';
import { Button, Field } from '../../ui/kit';

export default function ArsenalRoute() {
  const signedIn = useRequireSession('/gm/arsenal');
  return signedIn ? <ArsenalScreen /> : null;
}

function ArsenalScreen() {
  const router = useRouter();
  const arsenal = useGmCatalog((s) => s.arsenal);
  const loadError = useGmCatalog((s) => s.loadError);
  const [grade, setGrade] = useState('');
  const [tier, setTier] = useState<number | null>(null);
  const [limit, setLimit] = useState('');

  useFocusEffect(useCallback(() => {
    void useGmCatalog.getState().loadArsenal();
    useGmCatalog.getState().watch('arsenal', true);
    return () => useGmCatalog.getState().watch('arsenal', false);
  }, []));
  useEffect(() => () => { useGmCatalog.getState().clearError(); }, []);

  function confirmDelete(id: number, name: string) {
    Alert.alert('DELETE', deleteItemQuestion(name), [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'DELETE', style: 'destructive', onPress: () => { void useGmCatalog.getState().deleteItem(id).catch(() => {}); } },
    ]);
  }

  if (arsenal === null) {
    return <GmShell title="ARSENAL CATALOG"><LoadState loadError={loadError} retry={() => void useGmCatalog.getState().loadArsenal()} what="THE ARSENAL" /></GmShell>;
  }
  const g = grade || arsenal.credit_grades[0];
  const t = tier ?? arsenal.form.branches[0]?.tier ?? 1;
  const current = arsenal.grade_limits.find((l) => l.credit_grade === g && l.tier === t);
  const tryLimit = parseLimit(limit);

  return (
    <GmShell title="ARSENAL CATALOG">
      <Button label="NEW ITEM" onPress={() => router.push('/gm/arsenal-item' as any)} />
      {arsenal.items.map((i) => (
        <View key={i.id} style={[st.card, !i.active && { opacity: 0.55 }]}>
          <Pressable onPress={() => router.push(`/gm/arsenal-item?id=${i.id}` as any)} accessibilityRole="button">
            <Text style={st.name}>{i.name}</Text>
            <Text style={st.muted}>{itemLine(i)}</Text>
          </Pressable>
          <Button label="DELETE" kind="danger" onPress={() => confirmDelete(i.id, i.name)} />
        </View>
      ))}

      <Text style={st.head}>ACCESS RULES  ·  the grade each branch asks for</Text>
      {arsenal.form.branches.map((b) => (
        <Choices key={b.tier} label={b.label} options={arsenal.credit_grades.map((c) => ({ value: c, label: c }))}
          value={arsenal.tier_grades[String(b.tier)] ?? ''}
          onPick={(v) => void useGmCatalog.getState().setTierGrade(b.tier, v).catch(() => {})} />
      ))}

      <Text style={st.head}>LIMITS  ·  items a grade may hold in a branch</Text>
      {arsenal.grade_limits.map((l) => (
        <Text key={`${l.credit_grade}-${l.tier}`} style={st.muted}>{`${l.credit_grade}  ·  BRANCH ${l.tier}  ·  ${l.max_items ?? 'NO LIMIT'}`}</Text>
      ))}
      <Choices label="GRADE" options={arsenal.credit_grades.map((c) => ({ value: c, label: c }))} value={g} onPick={setGrade} />
      <Choices label="BRANCH" options={arsenal.form.branches.map((b) => ({ value: b.tier, label: b.label }))} value={t} onPick={setTier} />
      <Field label={`MAX ITEMS (empty = no limit${current ? `; now ${current.max_items ?? 'no limit'}` : ''})`} value={limit} onChangeText={setLimit} />
      <Button label="SAVE LIMIT" disabled={tryLimit === undefined}
        onPress={() => void useGmCatalog.getState().setGradeLimit(g, t, tryLimit as number | null).then(() => setLimit(''), () => {})} />
    </GmShell>
  );
}

import React, { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Button, Row } from '../ui/kit';
import { parseQuantity, quantityQuestion } from './format';
import { colors, radius, spacing, type } from '../theme';

/** "How many X to Y?": a number from 1 to what the row holds; OK stays off until it is valid. */
export function QuantityAsk({ name, verb, max, initial, okLabel, onOk, onCancel }: {
  name: string; verb: string; max: number; initial: number; okLabel: string; onOk: (n: number) => void; onCancel: () => void;
}) {
  const [text, setText] = useState(String(initial));
  const n = parseQuantity(text, max);
  return (
    <View style={{ marginTop: spacing.sm }}>
      <Text style={{ color: colors.text, marginBottom: spacing.xs }}>{quantityQuestion(name, verb)}</Text>
      <TextInput
        value={text}
        onChangeText={setText}
        keyboardType="number-pad"
        accessibilityLabel="Quantity"
        style={{ color: colors.text, borderWidth: 1, borderColor: n === null ? colors.error : colors.line, borderRadius: radius.md, padding: spacing.sm, backgroundColor: colors.cardHigh, fontSize: type.body }}
      />
      <Text style={{ color: colors.muted, fontSize: type.caption, marginTop: spacing.xs }}>{`1 to ${max}`}</Text>
      <Row>
        <View style={{ flex: 1 }}><Button label={okLabel} onPress={() => { if (n !== null) onOk(n); }} disabled={n === null} /></View>
        <View style={{ flex: 1 }}><Button label="CANCEL" kind="plain" onPress={onCancel} /></View>
      </Row>
    </View>
  );
}

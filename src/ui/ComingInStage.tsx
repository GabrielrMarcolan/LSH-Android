import React from 'react';
import { Screen, Title, Muted } from './kit';

export function ComingInStage({ title, stage }: { title: string; stage: number }) {
  return (
    <Screen>
      <Title>{title}</Title>
      <Muted>{`Arrives in stage ${stage}.`}</Muted>
    </Screen>
  );
}

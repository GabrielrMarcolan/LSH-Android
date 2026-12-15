import React, { useEffect } from 'react';
import { AppState } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as link from '../native/link';
import { useChat } from '../store/chat';
import { useGames } from '../store/games';
import { Banner } from '../ui/Banner';
import { CrashGate } from '../crash/CrashGate';
import { colors } from '../theme';
import { isNewer, latestRelease, useUpdate } from '../update/check';

// Before anything restores a session or connects, so replayed events are not shown as notifications.
link.setForeground(AppState.currentState === 'active');
useChat.getState().setAppActive(AppState.currentState === 'active');

export default function RootLayout() {
  useEffect(() => {
    // A resume before this listener attached would leave the module-load value stale.
    link.setForeground(AppState.currentState === 'active');
    useChat.getState().setAppActive(AppState.currentState === 'active');
    const sub = AppState.addEventListener('change', (s) => {
      link.setForeground(s === 'active');
      useChat.getState().setAppActive(s === 'active');
    });
    void useGames.getState().load();
    void latestRelease().then((r) => {
      const mine = Constants.expoConfig?.version ?? '0.0.0';
      if (r && isNewer(r.version, mine)) useUpdate.getState().set(r);
    });
    return () => sub.remove();
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen name="chat/new" />
        <Stack.Screen name="ficha/[id]" />
        <Stack.Screen name="ficha/edit/[id]" />
        <Stack.Screen name="ficha/new" />
        <Stack.Screen name="ficha/requests" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="arsenal" />
        <Stack.Screen name="storage" />
        <Stack.Screen name="research" />
        <Stack.Screen name="squads" />
        <Stack.Screen name="documents/index" />
        <Stack.Screen name="documents/[id]" />
        <Stack.Screen name="documents/new" />
        <Stack.Screen name="documents/trash" />
        <Stack.Screen name="documents/from-template" />
        <Stack.Screen name="documents/templates" />
        <Stack.Screen name="documents/template-edit" />
        <Stack.Screen name="gm/index" />
        <Stack.Screen name="gm/users" />
        <Stack.Screen name="gm/user/[id]" />
        <Stack.Screen name="gm/user/new" />
      </Stack>
      <Banner />
      <CrashGate />
    </SafeAreaProvider>
  );
}

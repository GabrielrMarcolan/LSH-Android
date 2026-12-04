import React, { useEffect } from 'react';
import { Tabs, useRouter } from 'expo-router';
import { useSession } from '../../store/session';
import { colors, font } from '../../theme';

export default function TabsLayout() {
  const router = useRouter();
  const current = useSession((s) => s.current);

  // Signed out (SIGN OUT, or the service ended the session): back to the games list.
  useEffect(() => {
    if (!current) router.replace('/');
  }, [current, router]);

  if (!current) return null;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.bg },
        tabBarStyle: { backgroundColor: colors.panel, borderTopColor: colors.line },
        tabBarActiveTintColor: colors.green,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontFamily: font.mono, fontSize: 11, fontWeight: '700' },
        tabBarIconStyle: { display: 'none' },
      }}
    >
      <Tabs.Screen name="chat" options={{ title: 'CHAT' }} />
      <Tabs.Screen name="ficha" options={{ title: 'FICHA' }} />
      <Tabs.Screen name="mapa" options={{ title: 'MAPA' }} />
      <Tabs.Screen name="batalha" options={{ title: 'BATALHA' }} />
      <Tabs.Screen name="mais" options={{ title: 'MAIS' }} />
    </Tabs>
  );
}

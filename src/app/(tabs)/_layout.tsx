import React, { useEffect } from 'react';
import { AppState } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { useSession } from '../../store/session';
import { totalUnread, useChat } from '../../store/chat';
import * as chatApi from '../../api/chat';
import { hasPendingRoute, takePendingRoute } from '../../notify/pending';
import { openRoute } from '../../notify/route';
import { colors, font } from '../../theme';

const PRESENCE_EVERY_MS = 5000;

export default function TabsLayout() {
  const router = useRouter();
  const current = useSession((s) => s.current);

  // Signed out (SIGN OUT, or the service ended the session): back to the games list.
  useEffect(() => {
    if (!current) router.replace('/');
  }, [current, router]);

  const unread = useChat(totalUnread);

  // A notification tapped before the session existed: open its place once the tabs show.
  const signedIn = !!current;
  useEffect(() => {
    if (!signedIn || !hasPendingRoute()) return;
    // (taken in the timer, after the tabs mounted: an effect run twice still opens it once)
    const timer = setTimeout(() => {
      const route = takePendingRoute();
      if (route) openRoute(router, route);
    }, 0);
    return () => clearTimeout(timer);
  }, [signedIn]);

  // Presence heartbeat: every 5 s while the app is in front and a session exists.
  useEffect(() => {
    if (!signedIn) return;
    void useChat.getState().refresh();
    let timer: ReturnType<typeof setInterval> | null = null;
    const beat = () => { chatApi.presence().then((online) => useChat.setState({ online })).catch(() => {}); };
    const start = () => { if (!timer) { beat(); timer = setInterval(beat, PRESENCE_EVERY_MS); } };
    const stop = () => { if (timer) { clearInterval(timer); timer = null; } };
    if (AppState.currentState === 'active') start();
    const sub = AppState.addEventListener('change', (s) => (s === 'active' ? start() : stop()));
    return () => { stop(); sub.remove(); };
  }, [signedIn]);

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
      <Tabs.Screen name="chat" options={{ title: 'CHAT', tabBarBadge: unread > 0 ? unread : undefined }} />
      <Tabs.Screen name="ficha" options={{ title: 'FICHA' }} />
      <Tabs.Screen name="mapa" options={{ title: 'MAPA' }} />
      <Tabs.Screen name="batalha" options={{ title: 'BATALHA' }} />
      <Tabs.Screen name="mais" options={{ title: 'MAIS' }} />
    </Tabs>
  );
}

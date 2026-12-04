import React, { useEffect, useRef } from 'react';
import { AppState, Image, type ColorValue } from 'react-native';
import { Tabs, useGlobalSearchParams, usePathname, useRouter } from 'expo-router';
import { takeAccountPicker, useSession } from '../../store/session';
import { totalUnread, useChat } from '../../store/chat';
import * as chatApi from '../../api/chat';
import { rememberRoute, toGamesList } from '../../notify/pending';
import { resumableTab } from '../../notify/route';
import { colors, font } from '../../theme';
import { TAB_ICONS, type TabName } from '../../ui/icons';

/** The tab's glyph (assets/icons/tabs, drawn like the PC's arsenal icons), tinted green when active, muted if not. */
function tabIcon(name: TabName) {
  return function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Image source={TAB_ICONS[name]} style={{ width: size, height: size, tintColor: color }} resizeMode="contain" />;
  };
}

const PRESENCE_EVERY_MS = 5000;

export default function TabsLayout() {
  const router = useRouter();
  const current = useSession((s) => s.current);
  const pathname = usePathname();
  const { game: linkGame } = useGlobalSearchParams<{ game?: string }>();
  const hadSession = useRef(!!current);
  const handledLink = useRef<string | null>(null);

  // Signed out (SIGN OUT, or the service ended the session): back to the games list; SWITCH ACCOUNT
  // then opens that game's account picker over it. Opened by a notification's lsh://chat or
  // lsh://ficha before any session (cold start): remember that tab and its game.
  useEffect(() => {
    if (current) {
      hadSession.current = true;
      return;
    }
    const tab = resumableTab(pathname);
    if (!hadSession.current && tab) rememberRoute(tab, linkGame || null);
    hadSession.current = true;
    const picker = takeAccountPicker();
    router.replace('/');
    if (picker) setTimeout(() => router.push({ pathname: '/login', params: { gameId: picker } }), 0);
  }, [current, router]);

  // lsh://chat or lsh://ficha ?game=<other game> while signed in elsewhere: restore that game first.
  const currentGame = current?.game.gameId ?? null;
  useEffect(() => {
    const tab = resumableTab(pathname);
    if (!currentGame || !linkGame || linkGame === currentGame || !tab) return;
    if (handledLink.current === linkGame) return;
    handledLink.current = linkGame;
    rememberRoute(tab, linkGame);
    toGamesList(router);
  }, [currentGame, linkGame, pathname, router]);

  const unread = useChat(totalUnread);

  // Presence heartbeat: every 5 s while the app is in front and a session exists.
  const signedIn = !!current;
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
      }}
    >
      <Tabs.Screen name="chat" options={{ title: 'CHAT', tabBarIcon: tabIcon('chat'), tabBarBadge: unread > 0 ? unread : undefined }} />
      <Tabs.Screen name="ficha" options={{ title: 'FICHA', tabBarIcon: tabIcon('ficha') }} />
      <Tabs.Screen name="mapa" options={{ title: 'MAPA', tabBarIcon: tabIcon('mapa') }} />
      <Tabs.Screen name="batalha" options={{ title: 'BATALHA', tabBarIcon: tabIcon('batalha') }} />
      <Tabs.Screen name="mais" options={{ title: 'MAIS', tabBarIcon: tabIcon('mais') }} />
    </Tabs>
  );
}

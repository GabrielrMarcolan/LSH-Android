import React, { useEffect, useState } from 'react';
import { Alert, PermissionsAndroid, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import * as link from '../../native/link';
import { getBackgroundPreference, setBackgroundPreference, useSession } from '../../store/session';
import { useChat } from '../../store/chat';
import { useGm } from '../../store/gm';
import { useGmCampaign } from '../../store/gmCampaign';
import { API_LEVEL } from '../../api/client';
import { KEEP_OPEN_TEXT, useUpdate } from '../../update/check';
import { Body, Button, Card, ListRow, Muted, Row, Screen, SectionLabel, Title } from '../../ui/kit';
import { Chip } from '../../ui/Chip';
import { displayLabel } from '../../ui/look';
import { PALETTES, PALETTE_NAMES, type PaletteName } from '../../palettes';
import { colors, currentThemeName, loadThemeName, saveThemeName, spacing, themePickerNote, type } from '../../theme';

const st = StyleSheet.create({
  list: { paddingVertical: spacing.xs },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginBottom: spacing.sm },
  swatch: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  swatchDot: { width: 16, height: 16, borderRadius: 8 },
  switchLabel: { color: colors.text, fontSize: type.body, flex: 1 },
});

const VERSION = Constants.expoConfig?.version ?? '0.0.0';

export default function Mais() {
  const router = useRouter();
  const current = useSession((s) => s.current);
  const update = useUpdate((s) => s.available);
  const downloading = useUpdate((s) => s.downloading);
  const progress = useUpdate((s) => s.progress);
  const unreadNotes = useChat((s) => s.unreadNotifications);
  const gmMenu = useGm((s) => s.menu);
  const auditAllowed = useGmCampaign((s) => s.auditAllowed);
  const [background, setBackground] = useState(false);
  const [note, setNote] = useState('');
  const [updateNote, setUpdateNote] = useState('');
  const [picked, setPicked] = useState<PaletteName>(() => loadThemeName());

  const gameId = current?.game.gameId;
  useEffect(() => {
    if (gameId) void getBackgroundPreference(gameId).then(setBackground);
  }, [gameId]);

  // Admins see GM at once; a clearance-4 manager is only known to the server: ask, and show it on success.
  useEffect(() => { if (gameId) void useGm.getState().loadMenu(); }, [gameId]);

  // The audit log is open to admins and clearance 3+: only the server knows, so ask; a 403 keeps it hidden.
  useEffect(() => { if (gameId) void useGmCampaign.getState().probeAudit(); }, [gameId]);

  if (!current) return null;
  const { game, user } = current;

  async function applyBackground(on: boolean) {
    setNote('');
    if (!on) {
      await setBackgroundPreference(game.gameId, false);
      link.setBackgroundEnabled(false, '');
      setBackground(false);
      return;
    }
    if (Platform.OS === 'android' && Platform.Version >= 33) {
      const r = await PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS' as any);
      if (r !== PermissionsAndroid.RESULTS.GRANTED) {
        setNote('Notifications are blocked for LSH. Allow them in Android settings to get alerts in the background.');
        return;
      }
    }
    if (!link.isIgnoringBatteryOptimizations()) {
      setNote('Android may stop LSH in the background to save battery. Allow LSH to run in the background?');
      try { await link.requestIgnoreBatteryOptimizations(); } catch { /* the user can still use it */ }
    }
    await setBackgroundPreference(game.gameId, true);
    link.setBackgroundEnabled(true, game.name);
    setBackground(true);
  }

  async function toggleBackground(on: boolean) {
    try {
      await applyBackground(on);
    } catch {
      setNote('Could not change background notifications. Try again.');
      setBackground(await getBackgroundPreference(game.gameId));
    }
  }

  // Forgets this account on this phone: the next sign-in asks for the password again.
  function confirmSignOut() {
    Alert.alert('SIGN OUT', `Sign out and forget ${user.display_name || user.username} on this phone?`, [
      { text: 'CANCEL', style: 'cancel' },
      { text: 'SIGN OUT', style: 'destructive', onPress: () => { void useSession.getState().signOut(); } },
    ]);
  }

  async function checkUpdates() {
    setUpdateNote('Checking...');
    const r = await useUpdate.getState().checkForUpdate(true);
    const v = useUpdate.getState().available;
    if (r === 'available' && v) {
      useUpdate.setState({ dismissed: false });
      setUpdateNote(`Version ${v.version} is available.`);
    } else if (r === 'latest') {
      setUpdateNote('You have the latest version.');
    } else {
      setUpdateNote('Could not check for updates. Try again later.');
    }
  }

  const placeholders: [string, number][] = [
  ];

  const nav = (title: string, route: string, right?: React.ReactNode, first?: boolean) => (
    <ListRow key={route} first={first} title={displayLabel(title)} chevron right={right} onPress={() => router.push(route as any)} />
  );

  return (
    <Screen>
      <Title>MAIS</Title>
      <Body>{user.display_name || user.username}</Body>
      <Muted>{`${user.role}${user.is_admin ? ' · GM' : ''} · ${game.name}`}</Muted>
      {update ? <Chip label={`UPDATE AVAILABLE: ${update.version}`} color={colors.warning} /> : null}

      <Card style={st.list}>
        {nav('NOTIFICATIONS', '/notifications',
          <Text style={{ color: unreadNotes > 0 ? colors.accent : colors.muted, fontSize: type.small, fontWeight: '600' }}>
            {unreadNotes > 0 ? `${unreadNotes} UNREAD` : 'NONE UNREAD'}
          </Text>, true)}
        {nav('ARSENAL & RECURSOS', '/arsenal')}
        {nav('PESQUISA', '/research')}
        {nav('ESQUADRÕES', '/squads')}
        {nav('DOCUMENTOS', '/documents')}
        {user.is_admin || gmMenu ? nav('GM', '/gm') : null}
        {auditAllowed ? nav('AUDIT LOG', '/audit') : null}
        {nav('STORAGE', '/storage')}
      </Card>

      <SectionLabel>THEME</SectionLabel>
      <Card>
        <View style={st.swatches}>
          {PALETTE_NAMES.map((name) => {
            const p = PALETTES[name];
            const on = picked === name;
            return (
              <Pressable key={name} accessibilityRole="button" accessibilityLabel={name} accessibilityState={{ selected: on }}
                hitSlop={7}
                onPress={() => { if (saveThemeName(name)) setPicked(name); else setNote('Could not save the theme. Try again.'); }}
                style={[st.swatch, { backgroundColor: p.bg, borderWidth: on ? 3 : 1, borderColor: on ? colors.text : colors.line }]}>
                <View style={[st.swatchDot, { backgroundColor: p.accent }]} />
              </Pressable>
            );
          })}
        </View>
        <Text style={{ color: colors.text, fontSize: type.small }}>{picked}</Text>
        {themePickerNote(currentThemeName, picked) ? <Muted>{themePickerNote(currentThemeName, picked)}</Muted> : null}
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={st.switchLabel}>{displayLabel('BACKGROUND NOTIFICATIONS')}</Text>
          <Switch value={background} onValueChange={(v) => void toggleBackground(v)}
            trackColor={{ true: colors.accent, false: colors.line }} thumbColor={colors.text} />
        </Row>
      </Card>
      {note ? <Muted>{note}</Muted> : null}

      {update ? <Button label={downloading ? `DOWNLOADING ${progress}%` : 'UPDATE'} onPress={() => void useUpdate.getState().startUpdate()} /> : null}
      <Button label="CHECK FOR UPDATES" onPress={() => void checkUpdates()} />
      {updateNote ? <Muted>{updateNote}</Muted> : null}
      {downloading ? <Muted>{KEEP_OPEN_TEXT}</Muted> : null}
      <Button label="SWITCH GAME" kind="plain" onPress={() => router.replace('/')} />
      <Button label="SWITCH ACCOUNT" kind="plain" onPress={() => void useSession.getState().switchAccount()} />
      <Button label="SIGN OUT (FORGET ACCOUNT)" kind="danger" onPress={confirmSignOut} />

      {placeholders.map(([name, stage]) => (
        <Row key={name} style={{ justifyContent: 'space-between', paddingVertical: spacing.sm }}>
          <Text style={{ color: colors.muted }}>{name}</Text>
          <Muted>{`arrives in stage ${stage}`}</Muted>
        </Row>
      ))}
      <Muted>{`LSH ${VERSION} · API ${API_LEVEL}`}</Muted>
    </Screen>
  );
}

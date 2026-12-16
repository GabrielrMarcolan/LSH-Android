import React, { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { decodePhoneInvite } from '../api/invite';
import { hello, type LshError } from '../api/client';
import { messages } from '../api/messages';
import { useGames } from '../store/games';
import { Button, Field, Muted } from '../ui/kit';
import { PushedScreen } from '../ui/PushedScreen';
import { colors, radius, spacing } from '../theme';

export default function Join() {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const joining = useRef(false); // synchronous guard: scan callbacks fire before a re-render

  async function join(text: string) {
    if (joining.current) return;
    joining.current = true;
    setBusy(true);
    setError('');
    try {
      const invite = decodePhoneInvite(text);
      const saved = { ...invite, host: invite.hosts[0] ?? '', lastUsed: new Date().toISOString() };
      const answer = await hello(saved);
      if (answer.state === 'system_unsupported') {
        setError(messages.systemUnsupported);
        return;
      }
      const game = { ...saved, host: answer.host };
      await useGames.getState().save(game);
      router.replace({ pathname: '/login', params: { gameId: game.gameId } });
    } catch (e) {
      setError((e as LshError).message || messages.unknown);
    } finally {
      joining.current = false;
      setBusy(false);
      setScanning(false);
    }
  }

  async function startScan() {
    setError('');
    const p = permission?.granted ? permission : await requestPermission();
    if (p?.granted) setScanning(true);
    else setError('Camera access is needed to scan the QR code. You can paste the code instead.');
  }

  return (
    <PushedScreen title="JOIN A GAME" onBack={() => router.back()}>
      {scanning ? (
        <View style={{ height: 320, marginBottom: spacing.md, borderRadius: radius.lg, overflow: 'hidden' }}>
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={busy || !scanning ? undefined : (r) => { void join(r.data); }}
          />
        </View>
      ) : null}
      <Button label={scanning ? 'STOP SCANNING' : 'SCAN QR'} kind={scanning ? 'plain' : 'primary'}
        onPress={() => (scanning ? setScanning(false) : void startScan())} disabled={busy} />
      <Muted>Or paste the invite code the GM sent you.</Muted>
      <Field label="PASTE CODE" value={code} onChangeText={setCode} multiline autoCapitalize="characters" placeholder="LSHM1-..." />
      {error ? <Text style={{ color: colors.error, marginBottom: spacing.sm }}>{error}</Text> : null}
      {busy ? <Muted>Contacting the GM's PC...</Muted> : null}
      <Button label="JOIN" onPress={() => void join(code)} disabled={busy || !code.trim()} />
    </PushedScreen>
  );
}

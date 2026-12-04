// Native side of PIN PICTURE: pick a gallery image and shrink it to fit 256x256 (PNG, or JPEG when
// the PNG is too big for the server's limit). The decisions live in format.ts.
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { pinBox, pinTooBig } from './format';

function clean(b64: string | undefined): string {
  return (b64 ?? '').replace(/\s+/g, '');
}

/** null: cancelled. Throws a player-facing message when no encoding fits the limit. */
export async function pickPin(): Promise<string | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: false, quality: 1 });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  const box = pinBox(a.width, a.height);
  const actions = box.width < a.width || box.height < a.height ? [{ resize: box }] : [];
  const png = await ImageManipulator.manipulateAsync(a.uri, actions, { format: ImageManipulator.SaveFormat.PNG, base64: true });
  const pngB64 = clean(png.base64);
  if (pngB64 && !pinTooBig(pngB64)) return pngB64;
  for (const quality of [0.85, 0.6, 0.4]) {
    const jpg = await ImageManipulator.manipulateAsync(a.uri, actions, { compress: quality, format: ImageManipulator.SaveFormat.JPEG, base64: true });
    const b64 = clean(jpg.base64);
    if (b64 && !pinTooBig(b64)) return b64;
  }
  throw new Error('That picture is too big for a pin. Pick a smaller one.');
}

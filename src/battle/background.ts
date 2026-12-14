// Native side of BACKGROUND: pick a gallery image, scale it to fit 1800 px and encode it as JPEG under the server's
// limit (as the PC). The decisions live in gm.ts.
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { BG_MAX_BYTES, BG_QUALITIES, BG_TOO_BIG, base64Bytes, bgBox } from './gm';

/** null: cancelled. Throws a GM-facing message when no encoding fits the limit. */
export async function pickBackground(): Promise<string | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: false, quality: 1 });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  const box = bgBox(a.width, a.height);
  const actions = box.width < a.width || box.height < a.height ? [{ resize: box }] : [];
  for (const quality of BG_QUALITIES) {
    const out = await ImageManipulator.manipulateAsync(a.uri, actions, { compress: quality, format: ImageManipulator.SaveFormat.JPEG, base64: true });
    const b64 = (out.base64 ?? '').replace(/\s+/g, '');
    if (b64 && base64Bytes(b64) <= BG_MAX_BYTES) return b64;
  }
  throw new Error(BG_TOO_BIG);
}

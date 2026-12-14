// Native side of MAP IMAGE: pick a gallery image, scale it to fit 2400 px and encode it as JPEG under the server's limit.
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { base64Bytes } from '../battle/gm';
import { MAP_IMAGE_MAX_BYTES, MAP_IMAGE_MAX_SIDE, MAP_IMAGE_QUALITIES, MAP_IMAGE_TOO_BIG } from './gm';

/** null: cancelled. Throws a GM-facing message when no encoding fits the limit. */
export async function pickMapImage(): Promise<string | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: false, quality: 1 });
  if (res.canceled || !res.assets?.length) return null;
  const a = res.assets[0];
  const longest = Math.max(a.width, a.height);
  const k = longest > MAP_IMAGE_MAX_SIDE ? MAP_IMAGE_MAX_SIDE / longest : 1;
  const actions = k < 1 ? [{ resize: { width: Math.max(1, Math.round(a.width * k)), height: Math.max(1, Math.round(a.height * k)) } }] : [];
  for (const quality of MAP_IMAGE_QUALITIES) {
    const out = await ImageManipulator.manipulateAsync(a.uri, actions, { compress: quality, format: ImageManipulator.SaveFormat.JPEG, base64: true });
    const b64 = (out.base64 ?? '').replace(/\s+/g, '');
    if (b64 && base64Bytes(b64) <= MAP_IMAGE_MAX_BYTES) return b64;
  }
  throw new Error(MAP_IMAGE_TOO_BIG);
}

import type { MediaKind } from '@pods/contracts';
import * as ImagePicker from 'expo-image-picker';
import { api } from './api';

const TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
type ImageType = (typeof TYPES)[number];

export interface PickedImage {
  id: string;
  /** Local file, for showing straight away. */
  uri: string;
}

/**
 * Lets the person pick a photo and uploads it. Null if they cancelled.
 * Throws with a readable message if the image is unusable or the upload fails.
 */
export async function pickAndUpload(kind: MediaKind, aspect?: [number, number]): Promise<PickedImage | null> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: !!aspect,
    aspect,
    quality: 0.8,
  });
  if (res.canceled || !res.assets[0]) return null;
  const asset = res.assets[0];
  const type = (asset.mimeType ?? 'image/jpeg') as ImageType;
  if (!TYPES.includes(type)) throw new Error('Use a JPEG, PNG or WebP image');
  const blob = await (await fetch(asset.uri)).blob();
  if (blob.size > 5 * 1024 * 1024) throw new Error('Images can be up to 5 MB');
  const media = await api.media.upload(kind, blob, type);
  return { id: media.id, uri: asset.uri };
}

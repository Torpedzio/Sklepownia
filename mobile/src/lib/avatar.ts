import * as ImagePicker from 'expo-image-picker';

import { photoFile, photoForm, type PhotoFile } from './photos';

/** The backend's upload limit; it stores the picture as a 512×512 square. */
export const MAX_AVATAR_BYTES = 10 * 1024 * 1024;

export type AvatarFile = PhotoFile;

export async function pickAvatar(): Promise<AvatarFile | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.85,
  });
  const asset = result.canceled ? undefined : result.assets[0];
  return asset ? photoFile(asset, MAX_AVATAR_BYTES, 'avatar.jpg') : null;
}

export function avatarForm(file: AvatarFile) {
  return photoForm('avatar', file);
}

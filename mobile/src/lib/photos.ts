import * as ImagePicker from 'expo-image-picker';

/** A web `File`, or what React Native's FormData takes for a file on the device. */
export type PhotoFile = Blob | { uri: string; name: string; type: string };

/** The backend's limit for a product photo; the shop gets it shrunk to 2048 px. */
const MAX_PHOTO_BYTES = 20 * 1024 * 1024;

const OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  quality: 0.85,
  // A JPEG instead of the iPhone's HEIC, which the backend doesn't read.
  preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
};

/** Photos from the gallery in the order chosen; none when the person backed out. Throws a message to show. */
export async function pickPhotos(limit: number, options?: { quality: number }): Promise<PhotoFile[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    ...OPTIONS,
    ...options,
    allowsMultipleSelection: limit > 1,
    orderedSelection: true,
    selectionLimit: limit,
  });
  // The web's file dialog ignores the limit.
  return result.canceled ? [] : result.assets.slice(0, limit).map((asset) => photoFile(asset, MAX_PHOTO_BYTES));
}

/** For the phone only: a browser on a phone offers the camera in its file dialog. */
export async function takePhoto(): Promise<PhotoFile[]> {
  const { granted } = await ImagePicker.requestCameraPermissionsAsync();
  if (!granted) throw new Error('Aplikacja nie ma dostępu do aparatu. Włącz go w ustawieniach telefonu.');
  const result = await ImagePicker.launchCameraAsync(OPTIONS);
  return result.canceled ? [] : result.assets.map((asset) => photoFile(asset, MAX_PHOTO_BYTES));
}

export function photoFile(asset: ImagePicker.ImagePickerAsset, maxBytes: number, name = 'zdjecie.jpg'): PhotoFile {
  if (asset.fileSize && asset.fileSize > maxBytes) {
    throw new Error(`Zdjęcie jest za duże. Wybierz plik do ${maxBytes / (1024 * 1024)} MB.`);
  }
  if (asset.file) return asset.file;
  return { uri: asset.uri, name: asset.fileName ?? name, type: asset.mimeType ?? 'image/jpeg' };
}

export function photoForm(field: string, file: PhotoFile) {
  const form = new FormData();
  form.append(field, file as Blob);
  return form;
}

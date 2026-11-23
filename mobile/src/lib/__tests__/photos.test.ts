import * as ImagePicker from 'expo-image-picker';

import { pickAvatar } from '../avatar';
import { pickPhotos, takePhoto } from '../photos';

jest.mock('expo-image-picker', () => ({
  UIImagePickerPreferredAssetRepresentationMode: { Compatible: 'compatible' },
  launchImageLibraryAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
}));

const asset = (fields = {}) => ({ uri: 'file:///a.jpg', fileName: 'a.jpg', mimeType: 'image/jpeg', ...fields });
const chosen = (...assets: object[]) => ({ canceled: false, assets });

beforeEach(() => jest.clearAllMocks());

test('photos from the gallery, no more than the limit', async () => {
  (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValue(
    chosen(asset(), asset({ fileName: null, mimeType: undefined }), asset()),
  );

  expect(await pickPhotos(2)).toEqual([
    { uri: 'file:///a.jpg', name: 'a.jpg', type: 'image/jpeg' },
    { uri: 'file:///a.jpg', name: 'zdjecie.jpg', type: 'image/jpeg' },
  ]);
  expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
    expect.objectContaining({
      allowsMultipleSelection: true,
      selectionLimit: 2,
      preferredAssetRepresentationMode: 'compatible',
    }),
  );
});

test('a file too big is refused before sending, and backing out gives nothing', async () => {
  (ImagePicker.launchImageLibraryAsync as jest.Mock)
    .mockResolvedValueOnce(chosen(asset({ fileSize: 21 * 1024 * 1024 })))
    .mockResolvedValueOnce(chosen(asset({ fileSize: 11 * 1024 * 1024 })))
    .mockResolvedValueOnce({ canceled: true, assets: null });

  await expect(pickPhotos(5)).rejects.toThrow('do 20 MB');
  await expect(pickAvatar()).rejects.toThrow('do 10 MB');
  expect(await pickPhotos(5)).toEqual([]);
});

test('the camera needs the permission', async () => {
  (ImagePicker.requestCameraPermissionsAsync as jest.Mock)
    .mockResolvedValueOnce({ granted: false })
    .mockResolvedValueOnce({ granted: true });
  (ImagePicker.launchCameraAsync as jest.Mock).mockResolvedValue(chosen(asset()));

  await expect(takePhoto()).rejects.toThrow('nie ma dostępu do aparatu');
  expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
  expect((await takePhoto()).length).toBe(1);
});

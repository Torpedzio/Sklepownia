import { Brand } from '@/constants/brand';

const app = require('../../../app.json');

test('the phone shows the brand under the app icon and in permission prompts', () => {
  const [, picker] = app.expo.plugins.find((plugin: unknown) => Array.isArray(plugin) && plugin[0] === 'expo-image-picker');

  expect(Brand.name).toBe('ShopBuilder');
  expect(app.expo.name).toBe(Brand.name);
  expect(picker.photosPermission).toMatch(/^ShopBuilder potrzebuje /);
  expect(picker.cameraPermission).toMatch(/^ShopBuilder potrzebuje /);
});

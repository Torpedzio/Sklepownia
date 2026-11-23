import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';

import { ProductImage } from '@/components/product-row';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Radius, Spacing } from '@/constants/theme';
import { useNotify } from '@/context/notifications';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { photoForm, pickPhotos, takePhoto, type PhotoFile } from '@/lib/photos';
import { plural } from '@/lib/plural';
import type { ProductDetail } from '@/lib/types';

/** The backend's limit for one product. */
const MAX_PHOTOS = 20;
/** Chosen in the gallery at once. */
const MAX_AT_ONCE = 10;

const photosCount = (count: number) => `${count} ${plural(count, ['zdjęcie', 'zdjęcia', 'zdjęć'])}`;

/** The product's photos, added from the camera or the gallery; `onChanged` gets the product read again after each. */
export function ProductPhotos({
  shopId,
  product,
  onChanged,
}: {
  shopId: string;
  product: ProductDetail;
  onChanged: (product: ProductDetail) => void;
}) {
  const theme = useTheme();
  const notify = useNotify();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [upload, setUpload] = useState<{ number: number; total: number } | null>(null);
  const [busy, setBusy] = useState<'main' | 'remove' | null>(null);

  const path = `/shops/${shopId}/products/${product.external_id}/images/`;
  const { images } = product;
  const room = MAX_PHOTOS - images.length;
  const selected = images.findIndex((image) => image.id === selectedId);
  const working = upload !== null || busy !== null;

  async function add(choose: () => Promise<PhotoFile[]>) {
    let added = 0;
    let files: PhotoFile[] = [];
    try {
      files = await choose();
      // One by one: the shop makes its sizes of each, and they stay in the order chosen.
      for (const file of files) {
        setUpload({ number: added + 1, total: files.length });
        onChanged(await api<ProductDetail>(path, { method: 'POST', body: photoForm('image', file) }));
        added += 1;
      }
      if (added) notify.success(`Dodane: ${photosCount(added)}.`);
    } catch (e) {
      const reason = (e instanceof ApiError && e.fieldErrors.image) || (e as Error).message;
      notify.error(added ? `Dodane: ${photosCount(added)} z ${files.length}. ${reason}` : reason);
    } finally {
      setUpload(null);
    }
  }

  async function change(kind: 'main' | 'remove') {
    const image = images[selected];
    if (kind === 'remove') {
      const sure = await confirm('Usunąć zdjęcie?', 'Zdjęcie zniknie z produktu w sklepie.', 'Usuń zdjęcie');
      if (!sure) return;
    }
    setBusy(kind);
    try {
      onChanged(
        kind === 'main'
          ? await api<ProductDetail>(`${path}${image.id}/main/`, { method: 'POST' })
          : await api<ProductDetail>(`${path}${image.id}/`, { method: 'DELETE' }),
      );
      setSelectedId(null);
      notify.success(kind === 'main' ? 'To zdjęcie jest teraz główne.' : 'Zdjęcie usunięte.');
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={styles.photos}>
      {images.length ? (
        <View style={styles.grid}>
          {images.map((image, index) => (
            <Pressable
              key={image.id}
              accessibilityRole="button"
              accessibilityLabel={`Zdjęcie ${index + 1} z ${images.length}${index === 0 ? ', główne' : ''}`}
              accessibilityState={{ selected: index === selected }}
              disabled={working}
              onPress={() => setSelectedId(index === selected ? null : image.id)}
              style={[styles.photo, { borderColor: index === selected ? theme.primary : 'transparent' }]}
            >
              <ProductImage uri={image.url} size={84} />
              {index === 0 ? (
                <View style={[styles.main, { backgroundColor: theme.surface }]}>
                  <ThemedText type="small">Główne</ThemedText>
                </View>
              ) : null}
            </Pressable>
          ))}
        </View>
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          Produkt nie ma jeszcze zdjęć. Pierwsze dodane będzie główne: klienci zobaczą je na liście w sklepie.
        </ThemedText>
      )}

      {selected >= 0 ? (
        <View style={styles.actions}>
          {selected > 0 ? (
            <Button
              title="Ustaw jako główne"
              icon="check"
              variant="secondary"
              loading={busy === 'main'}
              disabled={working}
              onPress={() => change('main')}
            />
          ) : null}
          <Button
            title="Usuń zdjęcie"
            icon="trash"
            variant="danger"
            loading={busy === 'remove'}
            disabled={working}
            onPress={() => change('remove')}
          />
        </View>
      ) : images.length ? (
        <ThemedText type="small" themeColor="textSecondary">
          Dotknij zdjęcia, żeby ustawić je jako główne albo usunąć.
        </ThemedText>
      ) : null}

      {upload ? (
        <View style={styles.progress}>
          <ActivityIndicator />
          <ThemedText type="small" accessibilityLiveRegion="polite">
            {upload.total > 1 ? `Wysyłamy zdjęcie ${upload.number} z ${upload.total}…` : 'Wysyłamy zdjęcie…'}
          </ThemedText>
        </View>
      ) : room > 0 ? (
        <View style={styles.actions}>
          {Platform.OS === 'web' ? null : (
            <Button title="Zrób zdjęcie" icon="camera" disabled={working} onPress={() => add(takePhoto)} />
          )}
          <Button
            title={Platform.OS === 'web' ? 'Dodaj zdjęcia' : 'Wybierz z galerii'}
            icon="plus"
            variant={Platform.OS === 'web' ? 'primary' : 'secondary'}
            disabled={working}
            onPress={() => add(() => pickPhotos(Math.min(room, MAX_AT_ONCE)))}
          />
        </View>
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          To już {MAX_PHOTOS} zdjęć, więcej się nie zmieści. Usuń któreś, żeby dodać nowe.
        </ThemedText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  photos: {
    gap: Spacing.three,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  photo: {
    padding: 2,
    borderWidth: 2,
    borderRadius: Radius.medium,
  },
  main: {
    position: 'absolute',
    left: Spacing.one,
    bottom: Spacing.one,
    paddingHorizontal: Spacing.one,
    borderRadius: Radius.small,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  progress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
});

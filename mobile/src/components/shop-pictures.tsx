import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { ShopPicture, ShopSettingsValues } from '@/lib/types';

const PICTURES: Record<ShopPicture, { title: string; hint: string; missing: string; add: string }> = {
  logo: {
    title: 'Logo',
    hint: 'Na górze sklepu i w e-mailach do klientów. Najlepiej PNG z przezroczystym tłem, szeroki na co najmniej 500 pikseli.',
    missing: 'Sklep nie ma jeszcze Twojego logo.',
    add: 'Dodaj logo',
  },
  icon: {
    title: 'Ikona',
    hint: 'Mały obrazek na karcie przeglądarki. Najlepiej kwadratowy, np. sam znak z logo.',
    missing: 'Sklep nie ma jeszcze Twojej ikony.',
    add: 'Dodaj ikonę',
  },
};

type Props = {
  branding: ShopSettingsValues['branding'];
  /** The shop is making another change. */
  busy: boolean;
  /** Both settle once the shop starts the change, or after reporting what went wrong. */
  onChange: (picture: ShopPicture) => Promise<void>;
  onRemove: (picture: ShopPicture) => Promise<void>;
};

export function ShopPictures({ branding, busy, onChange, onRemove }: Props) {
  const theme = useTheme();
  const [working, setWorking] = useState<`${'change' | 'remove'}-${ShopPicture}` | null>(null);

  async function run(action: 'change' | 'remove', picture: ShopPicture) {
    setWorking(`${action}-${picture}`);
    try {
      await (action === 'change' ? onChange(picture) : onRemove(picture));
    } finally {
      setWorking(null);
    }
  }

  return (
    <>
      {(['logo', 'icon'] as const).map((picture, index) => {
        const { title, hint, missing, add } = PICTURES[picture];
        const url = branding[`${picture}_url`];
        return (
          <View
            key={picture}
            style={[styles.picture, index > 0 && [styles.divider, { borderTopColor: theme.border }]]}>
            <View style={styles.text}>
              <ThemedText type="smallBold">{title}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {hint}
              </ThemedText>
            </View>
            {url ? (
              // White also in the dark theme, as most shops are; it shows how the picture's edges look.
              <View style={[styles.preview, picture === 'icon' && styles.square, { borderColor: theme.border }]}>
                <Image
                  source={{ uri: url }}
                  contentFit="contain"
                  accessibilityLabel={`${title} sklepu`}
                  style={styles.image}
                />
              </View>
            ) : (
              <ThemedText type="small" themeColor="textSecondary">
                {missing}
              </ThemedText>
            )}
            <View style={styles.buttons}>
              <Button
                title={url ? 'Zmień' : add}
                accessibilityLabel={url ? (picture === 'logo' ? 'Zmień logo' : 'Zmień ikonę') : undefined}
                icon={url ? 'edit' : 'plus'}
                variant={url ? 'secondary' : 'primary'}
                loading={working === `change-${picture}`}
                disabled={busy || working !== null}
                onPress={() => run('change', picture)}
              />
              {url ? (
                <Button
                  title="Usuń"
                  accessibilityLabel={picture === 'logo' ? 'Usuń logo' : 'Usuń ikonę'}
                  icon="trash"
                  variant="danger"
                  loading={working === `remove-${picture}`}
                  disabled={busy || working !== null}
                  onPress={() => run('remove', picture)}
                />
              ) : null}
            </View>
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  picture: {
    gap: Spacing.three,
  },
  divider: {
    paddingTop: Spacing.three,
    borderTopWidth: 1,
  },
  text: {
    gap: Spacing.half,
  },
  preview: {
    width: 260,
    maxWidth: '100%',
    height: 104,
    padding: Spacing.two,
    borderWidth: 1,
    borderRadius: Radius.medium,
    backgroundColor: '#ffffff',
  },
  square: {
    width: 80,
    height: 80,
  },
  image: {
    flex: 1,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
});

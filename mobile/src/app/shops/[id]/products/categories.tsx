import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { backArrowOptions } from '@/components/back-link';
import { CategoryForm } from '@/components/category-form';
import { Icon } from '@/components/icon';
import { Page } from '@/components/page';
import { PanelLink } from '@/components/panel-link';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Radius, Spacing } from '@/constants/theme';
import { useNotify } from '@/context/notifications';
import { useApiQuery } from '@/hooks/use-api-query';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { categoryDepth } from '@/lib/categories';
import { confirm } from '@/lib/confirm';
import { plural } from '@/lib/plural';
import { writeQuery } from '@/lib/query-cache';
import type { ProductCategories, ShopDetail, TreeCategory } from '@/lib/types';

/** Deeper ones stay at this indent, so names fit a phone. */
const MAX_INDENT = 4;

/** The shop's category tree: adding, renaming, moving and (the owner) deleting. */
export default function ShopCategoriesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const notify = useNotify();
  const path = `/shops/${id}/products/categories/`;
  const { data: shop } = useApiQuery<ShopDetail>(`/shops/${id}/`);
  const { data, error, isRefreshing, refresh } = useApiQuery<ProductCategories>(path);
  // The open category's id, or "new".
  const [open, setOpen] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  function saved(categories: ProductCategories) {
    writeQuery(path, categories);
    setOpen(null);
  }

  async function remove(category: TreeCategory) {
    const sure = await confirm(
      'Usunąć kategorię?',
      `„${category.name}” zniknie ze sklepu na stałe. Jej produkty zostaną w sklepie, tylko bez tej kategorii.`,
      'Usuń kategorię',
    );
    if (!sure) return;
    setDeleting(true);
    try {
      saved(await api<ProductCategories>(`${path}${category.id}/`, { method: 'DELETE' }));
      notify.success(`Usunięte: „${category.name}”.`);
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setDeleting(false);
    }
  }

  const header = (
    <>
      <Stack.Screen
        options={{
          title: 'Kategorie',
          ...backArrowOptions({ pathname: '/shops/[id]/products', params: { id } }, 'Wróć do produktów'),
        }}
      />
      <View style={styles.header}>
        <View style={styles.headerText}>
          <ThemedText type="title">Kategorie</ThemedText>
          {shop ? <ThemedText themeColor="textSecondary">{shop.name}</ThemedText> : null}
        </View>
        {data && open !== 'new' ? (
          <Button title="Dodaj kategorię" icon="plus" onPress={() => setOpen('new')} />
        ) : null}
      </View>
    </>
  );

  const card = [styles.card, { backgroundColor: theme.surface, borderColor: theme.border }];

  if (!data) {
    return (
      <Page maxWidth={760}>
        {header}
        {error ? (
          <View style={card}>
            <ThemedText themeColor="danger">{error.message}</ThemedText>
            <Button title="Spróbuj ponownie" variant="secondary" icon="refresh" onPress={refresh} style={styles.start} />
          </View>
        ) : (
          <ActivityIndicator style={styles.loader} />
        )}
      </Page>
    );
  }

  const categories = data.categories;

  return (
    <Page maxWidth={760} refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={refresh} />}>
      {header}

      {open === 'new' ? (
        <View style={card}>
          <ThemedText type="heading">Nowa kategoria</ThemedText>
          <CategoryForm shopId={id} categories={categories} onSaved={saved} onCancel={() => setOpen(null)} />
        </View>
      ) : null}

      {categories.length ? (
        <View style={[styles.list, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          {categories.map((category, index) => {
            const isOpen = open === category.id;
            const hasSubcategories = categories.some((other) => other.parent === category.id);
            return (
              <View
                key={category.id}
                style={[
                  styles.item,
                  index > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
                  { paddingLeft: Math.min(categoryDepth(categories, category.id), MAX_INDENT) * Spacing.four },
                ]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={category.name}
                  accessibilityState={{ expanded: isOpen }}
                  onPress={() => setOpen(isOpen ? null : category.id)}
                  style={styles.row}>
                  <View style={styles.rowText}>
                    <ThemedText type="smallBold">{category.name}</ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {category.products} {plural(category.products, ['produkt', 'produkty', 'produktów'])}
                    </ThemedText>
                  </View>
                  <Icon name={isOpen ? 'close' : 'edit'} size={18} color="textSecondary" />
                </Pressable>
                {isOpen ? (
                  <View style={styles.editor}>
                    <CategoryForm
                      shopId={id}
                      categories={categories}
                      category={category}
                      onSaved={saved}
                      onCancel={() => setOpen(null)}
                    />
                    {shop?.role !== 'owner' ? null : hasSubcategories ? (
                      <ThemedText type="small" themeColor="textSecondary">
                        Ma podkategorie. Żeby ją usunąć, najpierw je przenieś albo usuń.
                      </ThemedText>
                    ) : (
                      <Button
                        title="Usuń kategorię"
                        variant="danger"
                        icon="trash"
                        loading={deleting}
                        onPress={() => remove(category)}
                        style={styles.start}
                      />
                    )}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : open === 'new' ? null : (
        <View style={card}>
          <ThemedText type="heading">Sklep nie ma jeszcze kategorii</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Kategorie pomagają klientom znaleźć produkty. Dodaj pierwszą, a potem wybierz ją w produktach.
          </ThemedText>
        </View>
      )}

      <ThemedText type="small" themeColor="textSecondary">
        {shop?.platform === 'woocommerce'
          ? 'Liczba produktów to te widoczne dla klientów, bez podkategorii.'
          : 'Liczba produktów obejmuje podkategorie.'}{' '}
        Opis, zdjęcie i kolejność kategorii zmienisz na razie w panelu sklepu.
      </ThemedText>
      <PanelLink shopId={id} group="products" />
    </Page>
  );
}

const styles = StyleSheet.create({
  loader: {
    marginVertical: Spacing.six,
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
  },
  headerText: {
    gap: Spacing.one,
    flexShrink: 1,
  },
  card: {
    gap: Spacing.three,
    padding: Spacing.four,
    borderRadius: Radius.large,
    borderWidth: 1,
  },
  list: {
    borderRadius: Radius.large,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
  },
  item: {
    gap: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingVertical: Spacing.three,
  },
  rowText: {
    flexShrink: 1,
    gap: Spacing.half,
  },
  editor: {
    gap: Spacing.three,
    paddingBottom: Spacing.four,
  },
  start: {
    alignSelf: 'flex-start',
  },
});

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { ChipSelect } from '@/components/ui/chip-select';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useNotify } from '@/context/notifications';
import { api, ApiError } from '@/lib/api';
import { categoryBranch, categoryPath } from '@/lib/categories';
import type { ProductCategories, TreeCategory } from '@/lib/types';

/**
 * A category's name and the one it's in; with `category` it changes that one, without it adds one. `onSaved` gets the
 * shop's categories read again.
 */
export function CategoryForm({
  shopId,
  categories,
  category,
  onSaved,
  onCancel,
}: {
  shopId: string;
  categories: TreeCategory[];
  category?: TreeCategory;
  onSaved: (categories: ProductCategories) => void;
  onCancel: () => void;
}) {
  const notify = useNotify();
  const [name, setName] = useState(category?.name ?? '');
  // "" is the top level.
  const [parent, setParent] = useState(category?.parent ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const own = category ? categoryBranch(categories, category.id) : new Set<string>();
  const parents = [
    { value: '', label: 'Żadna (główna kategoria)' },
    ...categories
      .filter((other) => !own.has(other.id))
      .map((other) => ({ value: other.id, label: categoryPath(categories, other.id) })),
  ];

  async function save() {
    if (!name.trim()) {
      setErrors({ name: 'Podaj nazwę kategorii.' });
      return;
    }
    const changes: { name?: string; parent?: string | null } = {};
    if (name.trim() !== category?.name) changes.name = name.trim();
    if (!category || parent !== (category.parent ?? '')) changes.parent = parent || null;
    if (!Object.keys(changes).length) {
      onCancel();
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const saved = await api<ProductCategories>(
        category ? `/shops/${shopId}/products/categories/${category.id}/` : `/shops/${shopId}/products/categories/`,
        { method: category ? 'PATCH' : 'POST', body: changes },
      );
      notify.success(category ? 'Zapisane w sklepie.' : `Dodane: „${name.trim()}”.`);
      onSaved(saved);
    } catch (e) {
      const fieldErrors = e instanceof ApiError ? e.fieldErrors : {};
      setErrors(fieldErrors);
      if (!Object.keys(fieldErrors).length) notify.error((e as Error).message);
      setSaving(false);
    }
  }

  return (
    <View style={styles.form}>
      <TextField
        label="Nazwa kategorii"
        value={name}
        onChangeText={(value) => {
          setName(value);
          setErrors({});
        }}
        error={errors.name}
        maxLength={120}
        placeholder="np. Kubki"
      />
      {parents.length > 1 ? (
        <ChipSelect
          label="Kategoria nadrzędna"
          options={parents}
          value={parent}
          onChange={(value) => {
            setParent(value);
            setErrors({});
          }}
          error={errors.parent}
        />
      ) : null}
      <View style={styles.buttons}>
        <Button title={category ? 'Zapisz' : 'Dodaj'} loading={saving} onPress={save} />
        <Button title="Anuluj" variant="ghost" disabled={saving} onPress={onCancel} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: Spacing.three,
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
});

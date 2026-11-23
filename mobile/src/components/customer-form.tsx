import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { SwitchRow } from '@/components/ui/switch-row';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useNotify } from '@/context/notifications';
import { api, ApiError } from '@/lib/api';
import type { CustomerDetail } from '@/lib/types';

type Fields = Pick<CustomerDetail, 'first_name' | 'last_name' | 'email' | 'newsletter'>;

/** The account's data, corrected in the shop; `onSaved` gets the customer read again. */
export function CustomerForm({
  shopId,
  customer,
  onSaved,
  onCancel,
}: {
  shopId: string;
  customer: CustomerDetail;
  onSaved: (customer: CustomerDetail) => void;
  onCancel: () => void;
}) {
  const notify = useNotify();
  const [fields, setFields] = useState<Fields>({
    first_name: customer.first_name,
    last_name: customer.last_name,
    email: customer.email,
    newsletter: customer.newsletter,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  function set<K extends keyof Fields>(key: K, value: Fields[K]) {
    setFields({ ...fields, [key]: value });
    setErrors({ ...errors, [key]: '' });
  }

  async function save() {
    const trimmed = {
      ...fields,
      first_name: fields.first_name.trim(),
      last_name: fields.last_name.trim(),
      email: fields.email.trim(),
    };
    const changes = Object.fromEntries(
      Object.entries(trimmed).filter(([key, value]) => value !== customer[key as keyof Fields]),
    );
    if (!Object.keys(changes).length) {
      onCancel();
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const saved = await api<CustomerDetail>(`/shops/${shopId}/customers/${customer.external_id}/`, {
        method: 'PATCH',
        body: changes,
      });
      notify.success('Zapisane w sklepie.');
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
        label="Imię"
        value={fields.first_name}
        onChangeText={(value) => set('first_name', value)}
        error={errors.first_name}
        maxLength={100}
        autoCorrect={false}
      />
      <TextField
        label="Nazwisko"
        value={fields.last_name}
        onChangeText={(value) => set('last_name', value)}
        error={errors.last_name}
        maxLength={100}
        autoCorrect={false}
      />
      <TextField
        label="E-mail"
        value={fields.email}
        onChangeText={(value) => set('email', value)}
        error={errors.email}
        maxLength={100}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
      />
      {fields.newsletter === null ? null : (
        <SwitchRow
          label="Zgoda na newsletter"
          description="Włączaj tylko na prośbę klienta."
          value={fields.newsletter}
          onChange={(value) => set('newsletter', value)}
          error={errors.newsletter}
        />
      )}
      <ThemedText type="small" themeColor="textSecondary">
        Adresy w złożonych zamówieniach się nie zmienią. Klient będzie się logować nowym e-mailem.
      </ThemedText>
      <View style={styles.buttons}>
        <Button title="Zapisz" loading={saving} onPress={save} />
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

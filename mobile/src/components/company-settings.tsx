import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import type { ShopSettingsValues } from '@/lib/types';

type Company = ShopSettingsValues['company'];
type Field = keyof Company & string;

type Props = {
  value: (field: Field) => string;
  onChange: (field: Field, value: string) => void;
  error: (field: Field) => string | undefined;
  /** The seller's details for the terms, which are often the same. */
  documents: ShopSettingsValues['documents'];
  /** As edited; the codes' formats depend on it. */
  country: string;
  /** PrestaShop shows the tax number only on its invoices. */
  taxIdHint?: string;
};

const FIELDS: Field[] = ['street', 'postal_code', 'city', 'phone', 'tax_id'];

export function CompanySettings({ value, onChange, error, documents, country, taxIdHint }: Props) {
  const polish = country === 'PL';
  const empty = FIELDS.every((field) => !value(field));

  return (
    <>
      {empty && documents.street && documents.city ? (
        <Button
          title="Użyj danych z regulaminu"
          icon="document"
          variant="secondary"
          onPress={() => FIELDS.forEach((field) => onChange(field, documents[field]))}
          style={styles.start}
        />
      ) : null}
      <TextField
        label="Ulica i numer"
        value={value('street')}
        onChangeText={(text) => onChange('street', text)}
        error={error('street')}
        autoComplete="street-address"
        maxLength={100}
      />
      <View style={styles.row}>
        <TextField
          label="Kod pocztowy"
          placeholder={polish ? '00-000' : undefined}
          value={value('postal_code')}
          onChangeText={(text) => onChange('postal_code', text)}
          error={error('postal_code')}
          keyboardType={polish ? 'numbers-and-punctuation' : 'default'}
          autoComplete="postal-code"
          maxLength={12}
          style={styles.postalCode}
        />
        <View style={styles.flex}>
          <TextField
            label="Miejscowość"
            value={value('city')}
            onChangeText={(text) => onChange('city', text)}
            error={error('city')}
            maxLength={100}
          />
        </View>
      </View>
      <TextField
        label="Telefon (opcjonalnie)"
        value={value('phone')}
        onChangeText={(text) => onChange('phone', text)}
        error={error('phone')}
        keyboardType="phone-pad"
        autoComplete="tel"
        maxLength={30}
        style={styles.short}
      />
      <TextField
        label={polish ? 'NIP (opcjonalnie)' : 'Numer VAT (opcjonalnie)'}
        hint={taxIdHint}
        value={value('tax_id')}
        onChangeText={(text) => onChange('tax_id', text)}
        error={error('tax_id')}
        keyboardType={polish ? 'number-pad' : 'default'}
        maxLength={20}
        style={styles.short}
      />
    </>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    minWidth: 160,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.three,
  },
  postalCode: {
    width: 120,
  },
  short: {
    maxWidth: 240,
  },
  start: {
    alignSelf: 'flex-start',
  },
});

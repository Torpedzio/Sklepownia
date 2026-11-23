import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { ChipSelect } from '@/components/ui/chip-select';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useNotify } from '@/context/notifications';
import { api, ApiError } from '@/lib/api';
import { dayAhead, readDay, typedDay } from '@/lib/discounts';
import { currencySymbol } from '@/lib/format';
import type { Discount, DiscountFields, Platform } from '@/lib/types';

type Form = {
  code: string;
  kind: 'percent' | 'amount';
  amount: string;
  minimum: string;
  /** "none", or "day" for the one typed in `ends`. */
  term: 'none' | 'day';
  ends: string;
  limit: string;
  per_customer: string;
};

const CODE = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const MAX_CODE = 40;
const MONEY = /^\d{1,6}(\.\d{1,2})?$/;
const MAX_USES = 99_999;
const KINDS = [
  { value: 'percent', label: 'Procent' },
  { value: 'amount', label: 'Kwota' },
];
const TERMS = [
  { value: 'none', label: 'Bez terminu' },
  { value: 'day', label: 'Do wybranego dnia' },
];
const QUICK_TERMS: [string, number][] = [
  ['Tydzień', 7],
  ['Miesiąc', 30],
];

const number = (value: string) => value.trim().replace(/\s/g, '').replace(',', '.');

function initialForm(discount?: Discount): Form {
  // As typed in Poland: "12,50", and "10" for a whole number.
  const typed = (amount: string | null | undefined) =>
    (amount ?? '').replace(/\.00$/, '').replace('.', ',');
  return {
    code: discount?.code ?? '',
    kind: discount?.kind === 'amount' ? 'amount' : 'percent',
    amount: typed(discount?.amount),
    minimum: typed(discount?.minimum),
    term: discount?.ends ? 'day' : 'none',
    ends: discount?.ends ? typedDay(discount.ends) : '',
    limit: String(discount?.limit ?? ''),
    per_customer: String(discount?.per_customer ?? ''),
  };
}

function fieldsOf(form: Form): DiscountFields {
  const uses = (value: string) => (value.trim() ? Number(value) : null);
  return {
    code: form.code.trim(),
    kind: form.kind,
    amount: number(form.amount),
    minimum: Number(number(form.minimum)) ? number(form.minimum) : null,
    ends: form.term === 'day' ? readDay(form.ends) : null,
    limit: uses(form.limit),
    per_customer: uses(form.per_customer),
  };
}

/** A discount code: a new one, or with `discount` what was edited in that one; `onSaved` gets it as the shop has it. */
export function DiscountForm({
  shopId,
  platform,
  currency,
  discount,
  onSaved,
}: {
  shopId: string;
  platform?: Platform;
  currency: string;
  discount?: Discount;
  onSaved: (discount: Discount) => void;
}) {
  const notify = useNotify();
  const [initial] = useState(() => initialForm(discount));
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const symbol = currencySymbol(currency);

  function update<K extends keyof Form>(key: K, value: Form[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors(({ [key]: _, ...rest }) => rest);
  }

  function check() {
    const found: Record<string, string> = {};
    const code = form.code.trim();
    // One from the panel may have other characters; it stays unless it's changed.
    if (code !== initial.code) {
      if (code.length < 3) found.code = 'Kod musi mieć co najmniej 3 znaki.';
      else if (!CODE.test(code)) {
        found.code = 'Kod może mieć litery bez polskich znaków, cyfry, - i _; zaczyna się literą albo cyfrą.';
      }
    }
    const amount = number(form.amount);
    if (!MONEY.test(amount) || Number(amount) <= 0) {
      found.amount = form.kind === 'percent' ? 'Wpisz procent, np. 10.' : 'Wpisz kwotę, np. 20.';
    } else if (form.kind === 'percent' && Number(amount) > 100) {
      found.amount = 'Zniżka może mieć najwyżej 100%.';
    }
    if (form.minimum.trim() && !MONEY.test(number(form.minimum))) {
      found.minimum = 'Wpisz kwotę, np. 100, albo zostaw puste.';
    }
    if (form.term === 'day') {
      const ends = readDay(form.ends);
      if (!ends) found.ends = 'Wpisz dzień, np. 31.12.2026.';
      else if (form.ends !== initial.ends && ends < dayAhead(0)) found.ends = 'Ten dzień już minął.';
    }
    for (const key of ['limit', 'per_customer'] as const) {
      const value = form[key].trim();
      if (value && value !== initial[key] && !(/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= MAX_USES)) {
        found[key] = `Wpisz liczbę od 1 do ${MAX_USES.toLocaleString('pl-PL')} albo zostaw puste.`;
      }
    }
    return found;
  }

  /** For a code the shop has, only what was edited. */
  function body(): Partial<DiscountFields> {
    const all = fieldsOf(form);
    if (!discount) return all;
    const before = fieldsOf(initial);
    return Object.fromEntries(
      Object.entries(all).filter(([key, value]) => {
        const was = before[key as keyof DiscountFields];
        if (key !== 'amount' && key !== 'minimum') return value !== was;
        return (value === null ? null : Number(value)) !== (was === null ? null : Number(was));
      }),
    );
  }

  async function save() {
    const found = check();
    setErrors(found);
    if (Object.keys(found).length) return;
    const fields = body();
    if (discount && !Object.keys(fields).length) {
      notify.success('Nic się nie zmieniło.');
      return;
    }
    setSaving(true);
    try {
      const saved = discount
        ? await api<Discount>(`/shops/${shopId}/discounts/${discount.external_id}/`, { method: 'PATCH', body: fields })
        : await api<Discount>(`/shops/${shopId}/discounts/`, { method: 'POST', body: fields });
      notify.success(discount ? 'Zapisane w sklepie.' : `Kod ${saved.code} jest już w sklepie.`);
      onSaved(saved);
    } catch (e) {
      const fieldErrors = e instanceof ApiError ? e.fieldErrors : {};
      setErrors(fieldErrors);
      if (!Object.keys(fieldErrors).length) notify.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.form}>
      <TextField
        label="Kod"
        value={form.code}
        onChangeText={(value) => update('code', value)}
        error={errors.code}
        placeholder="np. LATO10"
        hint={
          platform === 'woocommerce'
            ? 'Klient wpisze go w koszyku dowolnymi literami. WooCommerce pokazuje kody małymi.'
            : 'Klient wpisze go w koszyku dużymi albo małymi literami.'
        }
        maxLength={MAX_CODE}
        autoCapitalize="characters"
        autoCorrect={false}
      />
      <ChipSelect
        label="Rodzaj zniżki"
        options={KINDS}
        value={form.kind}
        onChange={(value) => update('kind', value as Form['kind'])}
        error={errors.kind}
      />
      <TextField
        label={form.kind === 'percent' ? 'Zniżka (%)' : `Zniżka (${symbol})`}
        value={form.amount}
        onChangeText={(value) => update('amount', value)}
        error={errors.amount}
        hint="Od wartości produktów w koszyku, bez dostawy."
        keyboardType="decimal-pad"
      />
      <TextField
        label={`Najmniejsza wartość koszyka (${symbol})`}
        value={form.minimum}
        onChangeText={(value) => update('minimum', value)}
        error={errors.minimum}
        hint="Brutto, bez dostawy. Puste: każdy koszyk."
        keyboardType="decimal-pad"
      />
      <ChipSelect
        label="Termin"
        options={TERMS}
        value={form.term}
        onChange={(value) => update('term', value as Form['term'])}
        error={form.term === 'none' ? errors.ends : undefined}
      />
      {form.term === 'day' ? (
        <>
          <TextField
            label="Ostatni dzień"
            value={form.ends}
            onChangeText={(value) => update('ends', value)}
            error={errors.ends}
            placeholder="31.12.2026"
            hint="Tego dnia kod jeszcze działa."
            keyboardType="numbers-and-punctuation"
            autoCorrect={false}
          />
          <View style={styles.quick}>
            {QUICK_TERMS.map(([label, days]) => (
              <Button
                key={label}
                title={label}
                variant="secondary"
                onPress={() => update('ends', typedDay(dayAhead(days)))}
              />
            ))}
          </View>
        </>
      ) : null}
      <TextField
        label="Limit użyć"
        value={form.limit}
        onChangeText={(value) => update('limit', value)}
        error={errors.limit}
        hint="Ile zamówień w sumie. Puste: bez limitu."
        keyboardType="number-pad"
      />
      <TextField
        label="Limit na klienta"
        value={form.per_customer}
        onChangeText={(value) => update('per_customer', value)}
        error={errors.per_customer}
        hint={
          platform === 'woocommerce'
            ? 'Klienta sklep poznaje po koncie albo e-mailu. Puste: bez limitu.'
            : 'Obejmuje kupujących z kontem: bez konta sklep nie rozpozna klienta. Puste: bez limitu.'
        }
        keyboardType="number-pad"
      />
      <Button title={discount ? 'Zapisz' : 'Dodaj kod'} loading={saving} onPress={save} style={styles.start} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: Spacing.three,
  },
  quick: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  start: {
    alignSelf: 'flex-start',
  },
});

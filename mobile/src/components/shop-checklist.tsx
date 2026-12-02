import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Radius, Spacing } from '@/constants/theme';
import { useNotify } from '@/context/notifications';
import { useApiQuery } from '@/hooks/use-api-query';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { plural } from '@/lib/plural';
import type { ChecklistStepKey, ShopChecklist as Checklist, ShopDetail } from '@/lib/types';

const POLL_MS = 2500;

type Step = {
  title: string;
  description: string;
  action: { title: string; icon: IconName; onPress: () => void; variant?: 'primary' | 'secondary' };
};

type Props = {
  shop: ShopDetail;
  /** `section` as in the address: ?section=…. */
  onOpenSettings: (section: string) => void;
};

/** What's left before a new shop sells; steps tick off from the shop itself (no checkboxes), one open at a time. */
export function ShopChecklist({ shop, onOpenSettings }: Props) {
  const theme = useTheme();
  const notify = useNotify();
  const path = `/shops/${shop.id}/checklist/`;
  const { data, refresh } = useApiQuery<Checklist>(path, {
    refetchInterval: (current) => (current?.refreshing ? POLL_MS : false),
  });
  const [opened, setOpened] = useState<ChecklistStepKey | null>(null);
  const [busy, setBusy] = useState<'hide' | 'samples' | null>(null);

  if (!data?.available || !data.steps.length) return null;

  async function hide(ask: boolean) {
    if (
      ask &&
      !(await confirm(
        'Ukryć listę startową?',
        'Zniknie z ekranu sklepu. Kroki, których jeszcze nie ma, zrobisz dalej w ustawieniach i w panelu.',
        'Ukryj',
      ))
    )
      return;
    setBusy('hide');
    try {
      await api(path, { method: 'PATCH', body: { hidden: true } });
      await refresh();
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function removeSamples() {
    const confirmed = await confirm(
      'Usunąć przykładowe produkty?',
      'Produkty „Przykładowy produkt” znikną ze sklepu. Twoich produktów nie ruszymy. Tego nie da się cofnąć.',
      'Usuń',
    );
    if (!confirmed) return;
    setBusy('samples');
    try {
      await api(`/shops/${shop.id}/remove-sample-products/`, { method: 'POST' });
      notify.success('Usuwamy przykładowe produkty. Krok odhaczy się za chwilę.');
      await refresh();
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const done = data.steps.filter((step) => step.done).length;
  const total = data.steps.length;

  if (done === total) {
    return (
      <View style={styles.section}>
        <View style={styles.row}>
          <Check done />
          <ThemedText type="heading" style={styles.flex}>
            Sklep jest gotowy do sprzedaży
          </ThemedText>
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          Wszystkie kroki z listy startowej są zrobione. Listę możesz już ukryć.
        </ThemedText>
        <Button
          title="Ukryj listę"
          variant="secondary"
          loading={busy === 'hide'}
          onPress={() => hide(false)}
          style={styles.start}
        />
      </View>
    );
  }

  const samples = data.sample_products;
  const steps: Record<ChecklistStepKey, Step> = {
    payments: {
      title: 'Ustaw płatności',
      description: 'Przelew, płatność przy odbiorze albo płatności online. Bez tego klienci nie zapłacą za zamówienie.',
      action: { title: 'Ustaw płatności', icon: 'card', onPress: () => onOpenSettings('platnosci') },
    },
    shipping: {
      title: 'Ustaw wysyłkę',
      description: 'Kurier, darmowa dostawa od wybranej kwoty albo odbiór osobisty. Klient wybierze jedną z nich.',
      action: { title: 'Ustaw wysyłkę', icon: 'truck', onPress: () => onOpenSettings('wysylka') },
    },
    company: {
      title: 'Uzupełnij dane firmy',
      description: 'Adres, telefon i NIP. Klienci zobaczą w stopce i w e-mailach, od kogo kupują.',
      action: { title: 'Uzupełnij dane', icon: 'pin', onPress: () => onOpenSettings('dane-firmy') },
    },
    documents: {
      title: 'Dodaj regulamin i politykę prywatności',
      description:
        'Każdy sklep w Polsce musi je mieć. Napiszemy je z danych sklepu i opublikujemy, a po zmianach zaktualizujemy.',
      action: { title: 'Przygotuj regulamin', icon: 'document', onPress: () => onOpenSettings('regulamin') },
    },
    logo: {
      title: 'Dodaj logo',
      description: 'Pokaże się na górze sklepu i w e-mailach do klientów. Ikonę na kartę przeglądarki dodasz obok.',
      action: { title: 'Dodaj logo', icon: 'palette', onPress: () => onOpenSettings('wyglad') },
    },
    products: {
      title: 'Dodaj pierwszy produkt',
      description: 'Wystarczy nazwa i cena, a zdjęcia zrobisz od razu telefonem. Krok odhaczy się sam.',
      action: {
        title: 'Dodaj produkt',
        icon: 'plus',
        onPress: () => router.push({ pathname: '/shops/[id]/products/new', params: { id: String(shop.id) } }),
      },
    },
    sample_products: {
      title: 'Usuń przykładowe produkty',
      description: samples
        ? `W sklepie ${plural(samples, ['jest', 'są', 'jest'])} jeszcze ${samples} ${plural(samples, [
            'przykładowy produkt',
            'przykładowe produkty',
            'przykładowych produktów',
          ])} z zakładania. Usuń je, zanim pokażesz sklep klientom.`
        : 'Produkty dodane przy zakładaniu sklepu. Usuń je, zanim pokażesz sklep klientom.',
      action: { title: 'Usuń przykładowe', icon: 'trash', variant: 'secondary', onPress: removeSamples },
    },
    notifications: {
      title: 'Włącz powiadomienia',
      description: 'O nowym zamówieniu dowiesz się od razu, w aplikacji na telefonie.',
      action: { title: 'Włącz powiadomienia', icon: 'bell', onPress: () => router.push('/notifications') },
    },
    test_order: {
      title: 'Złóż próbne zamówienie',
      description: 'Kup coś we własnym sklepie, żeby sprawdzić koszyk, płatność i dostawę. Potem anulujesz je w aplikacji.',
      action: { title: 'Otwórz sklep', icon: 'external', onPress: () => Linking.openURL(shop.url) },
    },
  };

  // The step tapped last while it's still to do, or else the next one.
  const open = data.steps.filter((step) => !step.done);
  const expanded = (open.find((step) => step.key === opened) ?? open[0]).key;

  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <ThemedText type="heading">Do zrobienia</ThemedText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ukryj listę"
          disabled={busy === 'hide'}
          onPress={() => hide(true)}
          hitSlop={Spacing.two}
          style={({ pressed, hovered }) => (pressed || hovered ? styles.pressed : undefined)}>
          <ThemedText type="small" themeColor="textSecondary" style={styles.quiet}>
            Ukryj
          </ThemedText>
        </Pressable>
      </View>
      <View style={styles.row}>
        <Progress steps={data.steps} next={expanded} />
        <ThemedText type="small" themeColor="textSecondary">
          {data.refreshing ? 'Sprawdzamy sklep…' : `${done} z ${total} gotowe`}
        </ThemedText>
      </View>
      <View style={{ borderTopWidth: 1, borderTopColor: theme.border }}>
        {data.steps.map((step) => (
          <StepRow
            key={step.key}
            step={steps[step.key]}
            done={step.done}
            expanded={step.key === expanded}
            busy={step.key === 'sample_products' && busy === 'samples'}
            onOpen={() => setOpened(step.key)}
          />
        ))}
      </View>
      <ThemedText type="small" themeColor="textSecondary">
        Kroki odhaczają się same, gdy coś zmienisz w sklepie.
      </ThemedText>
    </View>
  );
}

type StepRowProps = {
  step: Step;
  done: boolean;
  expanded: boolean;
  busy: boolean;
  onOpen: () => void;
};

/** A line a step; the one to do now is a box with its description and button. */
function StepRow({ step, done, expanded, busy, onOpen }: StepRowProps) {
  const theme = useTheme();
  return (
    <View
      testID={expanded ? 'step-next' : undefined}
      style={
        expanded
          ? [styles.step, styles.next, { backgroundColor: theme.surfaceMuted, borderColor: theme.border }]
          : [styles.step, { borderBottomWidth: 1, borderBottomColor: theme.border }]
      }>
      <Pressable
        accessibilityRole={done ? 'text' : 'button'}
        accessibilityLabel={done ? `${step.title}: zrobione` : step.title}
        accessibilityState={done ? undefined : { expanded }}
        disabled={done || expanded}
        onPress={onOpen}
        style={styles.row}>
        <Check done={done} current={expanded} />
        <ThemedText
          type={expanded ? 'smallBold' : 'small'}
          themeColor={done ? 'textSecondary' : 'text'}
          style={styles.flex}>
          {step.title}
        </ThemedText>
        {!done && !expanded ? <Icon name="chevronDown" size={16} color="textSecondary" /> : null}
      </Pressable>
      {expanded ? (
        <View style={styles.stepBody}>
          <ThemedText type="small" themeColor="textSecondary">
            {step.description}
          </ThemedText>
          <Button
            title={step.action.title}
            icon={step.action.icon}
            variant={step.action.variant ?? 'primary'}
            loading={busy}
            onPress={step.action.onPress}
            style={styles.start}
          />
        </View>
      ) : null}
    </View>
  );
}

function Check({ done = false, current = false }: { done?: boolean; current?: boolean }) {
  const theme = useTheme();
  if (!done) return <View style={[styles.check, { borderColor: current ? theme.text : theme.borderStrong }]} />;
  return (
    <View style={[styles.check, { backgroundColor: theme.text, borderColor: theme.text }]}>
      <Icon name="check" size={11} tintColor={theme.background} />
    </View>
  );
}

/** A segment a step, in the list's order: done ones dark, the one to do now in the accent. */
function Progress({ steps, next }: { steps: Checklist['steps']; next: ChecklistStepKey }) {
  const theme = useTheme();
  const done = steps.filter((step) => step.done).length;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Zrobione kroki"
      accessibilityValue={{ min: 0, max: steps.length, now: done, text: `${done} z ${steps.length}` }}
      style={styles.segments}>
      {steps.map((step) => {
        const state = step.done ? 'done' : step.key === next ? 'next' : 'todo';
        const color = { done: theme.text, next: theme.accent, todo: theme.border }[state];
        return (
          <View key={step.key} testID={`step-segment-${state}`} style={[styles.segment, { backgroundColor: color }]} />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  section: {
    gap: Spacing.three,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  quiet: {
    textDecorationLine: 'underline',
  },
  pressed: {
    opacity: 0.7,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  start: {
    alignSelf: 'flex-start',
  },
  segments: {
    flex: 1,
    flexDirection: 'row',
    gap: 3,
  },
  segment: {
    flex: 1,
    height: 5,
    borderRadius: 2,
  },
  step: {
    gap: Spacing.two,
    minHeight: 44,
    justifyContent: 'center',
    paddingVertical: Spacing.two,
  },
  next: {
    marginVertical: Spacing.two,
    padding: Spacing.three,
    borderWidth: 1,
    borderRadius: Radius.medium,
  },
  stepBody: {
    gap: Spacing.three,
    // Under the title, past the circle.
    paddingLeft: 18 + Spacing.two,
  },
  check: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

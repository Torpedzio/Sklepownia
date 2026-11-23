import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import type { OrderAddress } from '@/lib/types';

export function AddressLines({ address }: { address: OrderAddress }) {
  const lines = [
    address.name,
    address.company,
    ...address.lines,
    [address.postcode, address.city].filter(Boolean).join(' '),
    address.country,
    address.phone ? `tel. ${address.phone}` : '',
  ].filter(Boolean);
  return (
    <View>
      {lines.map((line, index) => (
        <ThemedText key={index} type="small" selectable>
          {line}
        </ThemedText>
      ))}
    </View>
  );
}

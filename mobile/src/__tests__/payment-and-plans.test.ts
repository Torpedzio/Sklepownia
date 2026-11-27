import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { API_URL } from '@/lib/api';
import { goToPayment, paymentReturnUrl } from '@/lib/payment';
import { loadPlans } from '@/lib/plans';
import type { Checkout, Payment } from '@/lib/types';

jest.mock('expo-router', () => require('@/testing/router'));
jest.mock('expo-linking', () => ({ createURL: (path: string) => `sklepownia://${path.replace(/^\//, '')}` }));
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn(async () => ({ type: 'dismiss' })) }));

const checkout = { payment: { id: 41 } as Payment, redirect_url: 'https://secure.tpay.com/?title=TR-1' } as Checkout;

beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.restoreAllMocks());

describe('going to the payment', () => {
  test('a phone opens the gateway in the system browser and then asks how the payment ended', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');

    await goToPayment(checkout);

    expect(WebBrowser.openAuthSessionAsync).toHaveBeenCalledWith(
      'https://secure.tpay.com/?title=TR-1',
      'sklepownia://billing/return',
    );
    expect(router.replace).toHaveBeenCalledWith({ pathname: '/billing/return', params: { payment: '41' } });
  });

  test('the web leaves for the gateway and comes back by its redirect', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const assign = jest.fn();
    const location = globalThis.location;
    Object.defineProperty(globalThis, 'location', { value: { assign }, configurable: true });
    try {
      await goToPayment(checkout);
    } finally {
      Object.defineProperty(globalThis, 'location', { value: location, configurable: true });
    }

    expect(assign).toHaveBeenCalledWith('https://secure.tpay.com/?title=TR-1');
    expect(WebBrowser.openAuthSessionAsync).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  test('the gateway sends the payer back to the return screen', () => {
    expect(paymentReturnUrl()).toBe('sklepownia://billing/return');
  });
});

describe('loading the plans for the page', () => {
  const plans = [{ code: 'standard', name: 'Standard', price: '49.00' }];

  test('the prices come from the platform', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(plans)));

    expect(await loadPlans()).toEqual({ plans });
    expect(fetch).toHaveBeenCalledWith(
      `${API_URL}/billing/plans/`,
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  test('an error answer leaves the fetching to the page', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 503 }));

    expect(await loadPlans()).toEqual({ plans: null });
  });

  test('a platform that does not answer in time leaves the fetching to the page', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new DOMException('The operation timed out.', 'TimeoutError'));

    expect(await loadPlans()).toEqual({ plans: null });
  });
});

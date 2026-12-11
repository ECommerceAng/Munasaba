import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ElementRef } from '@angular/core';
import { PaypalActions, PaypalButton, PaypalOrder, PaypalSdk } from './paypal-button';

describe('PayPal Sandbox result validation', () => {
  let component: PaypalButton;
  let callbacks: Parameters<PaypalSdk['Buttons']>[0];
  let actions: PaypalActions;
  let result: PaypalOrder;

  beforeEach(async () => {
    result = {
      id: 'SANDBOX-ORDER',
      status: 'COMPLETED',
      purchase_units: [
        {
          payments: {
            captures: [
              {
                id: 'CAPTURE',
                status: 'COMPLETED',
                amount: { currency_code: 'USD', value: '84.60' },
              },
            ],
          },
        },
      ],
    };
    const sdk: PaypalSdk = {
      Buttons: (options) => {
        if (options.fundingSource === 'card' && !['black', 'white'].includes(options.style.color))
          throw new Error('Invalid card button color');
        callbacks = options;
        return { isEligible: () => true, render: async () => {}, close: async () => {} };
      },
    };
    Object.defineProperty(window, 'paypal', { value: sdk, configurable: true });
    actions = {
      order: { create: vi.fn(async () => 'SANDBOX-ORDER'), capture: vi.fn(async () => result) },
    };
    component = new PaypalButton();
    component.container = new ElementRef(document.createElement('div'));
    component.prepare = async () => 84.6;
    await component.ngAfterViewInit();
    await callbacks.createOrder({}, actions);
  });

  afterEach(() => {
    component.ngOnDestroy();
    Reflect.deleteProperty(window, 'paypal');
  });

  it('sends the calculated USD amount and emits a matched completed capture', async () => {
    const received = vi.fn();
    component.approved.subscribe(received);
    await callbacks.onApprove({ orderID: 'SANDBOX-ORDER' }, actions);
    expect(actions.order.create).toHaveBeenCalledWith({
      purchase_units: [{ amount: { currency_code: 'USD', value: '84.60' } }],
    });
    expect(received).toHaveBeenCalledWith({ transactionId: 'SANDBOX-ORDER', amountUsd: 84.6 });
  });

  it('rejects mismatched amounts, currency, status and invalid numbers', async () => {
    const received = vi.fn();
    component.approved.subscribe(received);
    const capture = result.purchase_units[0].payments!.captures![0];
    for (const value of ['1.00', 'NaN', '-84.60']) {
      capture.amount.value = value;
      await expect(callbacks.onApprove({ orderID: 'SANDBOX-ORDER' }, actions)).rejects.toThrow();
    }
    capture.amount.value = '84.60';
    capture.amount.currency_code = 'EUR';
    await expect(callbacks.onApprove({ orderID: 'SANDBOX-ORDER' }, actions)).rejects.toThrow();
    capture.amount.currency_code = 'USD';
    result.status = 'APPROVED';
    await expect(callbacks.onApprove({ orderID: 'SANDBOX-ORDER' }, actions)).rejects.toThrow();
    expect(received).not.toHaveBeenCalled();
  });

  it('rejects a receipt for a different PayPal order', async () => {
    await expect(callbacks.onApprove({ orderID: 'OTHER-ORDER' }, actions)).rejects.toThrow();
  });

  it('uses hosted card checkout when card payment is selected', async () => {
    component.ngOnDestroy();
    const card = new PaypalButton();
    card.container = new ElementRef(document.createElement('div'));
    card.prepare = async () => 84.6;
    card.fundingSource = 'card';
    await card.ngAfterViewInit();
    expect(callbacks.fundingSource).toBe('card');
    expect(callbacks.style.color).toBe('black');
    expect(callbacks.style.label).toBeUndefined();
    card.ngOnDestroy();
  });

  it('reports cancellation without emitting a paid receipt', () => {
    const cancelled = vi.fn();
    const approved = vi.fn();
    component.cancelled.subscribe(cancelled);
    component.approved.subscribe(approved);
    callbacks.onCancel();
    expect(cancelled).toHaveBeenCalledTimes(1);
    expect(approved).not.toHaveBeenCalled();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ElementRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PaypalActions, PaypalButton, PaypalOrder, PaypalSdk } from './paypal-button';
import { shopConfig } from '../../data-access/shop-config';

describe('PayPal Sandbox result validation', () => {
  let component: PaypalButton;
  let callbacks: Parameters<PaypalSdk['Buttons']>[0];
  let actions: PaypalActions;
  let result: PaypalOrder;

  beforeEach(async () => {
    shopConfig.simulatePayments = false;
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
    shopConfig.simulatePayments = true;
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

describe('Local payment simulation', () => {
  it('accepts arbitrary expired card fields without loading PayPal and emits one mock receipt', async () => {
    shopConfig.simulatePayments = true;
    const sdk = { Buttons: vi.fn() };
    Object.defineProperty(window, 'paypal', { value: sdk, configurable: true });
    TestBed.configureTestingModule({ imports: [PaypalButton] });
    const fixture = TestBed.createComponent(PaypalButton);
    const component = fixture.componentInstance;
    component.fundingSource = 'card';
    component.prepare = vi.fn(async () => 84.6);
    const received = vi.fn();
    component.approved.subscribe(received);
    fixture.detectChanges();
    const form: HTMLFormElement = fixture.nativeElement.querySelector('form');
    expect(form.noValidate).toBe(true);
    const inputs = form.querySelectorAll('input');
    inputs[0].value = 'Demo User';
    inputs[1].value = '0000 0000 0000 0000';
    inputs[2].value = '12/23';
    inputs[3].value = '123';
    inputs[1].value = '123';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(component.simulationError()).toContain('16'));
    expect(component.prepare).not.toHaveBeenCalled();
    inputs[1].value = '0000 0000 0000 0000';
    inputs[3].value = '12';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(component.simulationError()).toContain('3 أو 4'));
    expect(received).not.toHaveBeenCalled();
    inputs[3].value = '123';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(received).toHaveBeenCalledTimes(1));
    await component.simulate(new Event('submit', { cancelable: true }));
    expect(sdk.Buttons).not.toHaveBeenCalled();
    expect(received).toHaveBeenCalledTimes(1);
    expect(received).toHaveBeenCalledWith({ transactionId: expect.stringMatching(/^SIM-/), amountUsd: 84.6 });
    expect(JSON.stringify(received.mock.calls)).not.toContain('0000');
    fixture.destroy();
    Reflect.deleteProperty(window, 'paypal');
  });
  it('completes the PayPal demo without a login or card and emits only once', async () => {
    shopConfig.simulatePayments = true;
    TestBed.configureTestingModule({ imports: [PaypalButton] });
    const fixture = TestBed.createComponent(PaypalButton);
    const component = fixture.componentInstance;
    component.fundingSource = 'paypal';
    component.prepare = vi.fn(async () => 14.1);
    const received = vi.fn();
    component.approved.subscribe(received);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('input')).toHaveLength(0);
    expect(fixture.nativeElement.textContent).toContain('بدون تسجيل دخول');
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(received).toHaveBeenCalledTimes(1));
    await component.simulate(new Event('submit', { cancelable: true }));
    expect(received).toHaveBeenCalledTimes(1);
    expect(received).toHaveBeenCalledWith({ transactionId: expect.stringMatching(/^SIM-/), amountUsd: 14.1 });
    fixture.destroy();
  });
  it('keeps order and amount validation before confirming a simulated payment', async () => {
    const component = new PaypalButton();
    component.prepare = vi.fn().mockRejectedValueOnce(new Error('Stock unavailable')).mockResolvedValueOnce(0);
    const received = vi.fn();
    component.approved.subscribe(received);
    await component.simulate(new Event('submit', { cancelable: true }));
    expect(component.simulationError()).toBe('Stock unavailable');
    await component.simulate(new Event('submit', { cancelable: true }));
    expect(received).not.toHaveBeenCalled();
    expect(component.simulationDone()).toBe(false);
    component.ngOnDestroy();
  });
});

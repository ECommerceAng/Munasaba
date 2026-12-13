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

describe('PayPal preview with local demo completion', () => {
  beforeEach(() => { shopConfig.simulatePayments = true; });
  afterEach(() => { Reflect.deleteProperty(window, 'paypal'); vi.restoreAllMocks(); });

  it('renders the official PayPal buttons and completes once without card validation or a capture', async () => {
    let callbacks!: Parameters<PaypalSdk['Buttons']>[0];
    const render = vi.fn(async () => {});
    const sdk: PaypalSdk = { Buttons: vi.fn(options => {
      callbacks = options;
      return { isEligible: () => true, render, close: async () => {} };
    }) };
    Object.defineProperty(window, 'paypal', { value: sdk, configurable: true });
    TestBed.configureTestingModule({ imports: [PaypalButton] });
    const fixture = TestBed.createComponent(PaypalButton);
    const component = fixture.componentInstance;
    component.fundingSource = 'all';
    component.prepare = vi.fn(async () => 84.6);
    const received = vi.fn();
    component.approved.subscribe(received);
    fixture.detectChanges();
    await vi.waitFor(() => expect(render).toHaveBeenCalledOnce());
    expect(callbacks.fundingSource).toBeUndefined();
    const actions: PaypalActions = { order: { create: vi.fn(async () => 'PREVIEW'), capture: vi.fn() } };
    await callbacks.createOrder({}, actions);
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('.demo-complete');
    button.click();
    await vi.waitFor(() => expect(received).toHaveBeenCalledOnce());
    await callbacks.onApprove({ orderID: 'PREVIEW' }, actions);
    await component.simulate(new Event('click', { cancelable: true }));
    expect(actions.order.capture).not.toHaveBeenCalled();
    expect(received).toHaveBeenCalledTimes(1);
    expect(received).toHaveBeenCalledWith({ transactionId: expect.stringMatching(/^SIM-/), amountUsd: 84.6 });
    await expect(callbacks.createOrder({}, actions)).rejects.toThrow('cannot be submitted again');
    expect(fixture.nativeElement.querySelector('input')).toBeNull();
    fixture.destroy();
  });

  it('keeps demo completion available when the PayPal SDK fails', async () => {
    Object.defineProperty(window, 'paypal', { value: { Buttons: () => { throw new Error('offline'); } }, configurable: true });
    const component = new PaypalButton();
    component.container = new ElementRef(document.createElement('div'));
    component.prepare = vi.fn(async () => 14.1);
    const received = vi.fn(), failed = vi.fn();
    component.approved.subscribe(received);
    component.failed.subscribe(failed);
    await component.ngAfterViewInit();
    expect(component.gatewayLoading()).toBe(false);
    expect(component.gatewayError()).toContain('complete the demo payment');
    expect(failed).not.toHaveBeenCalled();
    await component.simulate(new Event('click', { cancelable: true }));
    expect(received).toHaveBeenCalledWith({ transactionId: expect.stringMatching(/^SIM-/), amountUsd: 14.1 });
    component.ngOnDestroy();
  });

  it('loads only the public Sandbox client in simulation mode', async () => {
    const previous = shopConfig.paypalClientId;
    shopConfig.paypalClientId = 'some-other-client';
    const component = new PaypalButton();
    component.container = new ElementRef(document.createElement('div'));
    const loading = component.ngAfterViewInit();
    const script = document.querySelector<HTMLScriptElement>('script[src*="paypal.com/sdk/js"]')!;
    try {
      expect(new URL(script.src).searchParams.get('client-id')).toBe('sb');
      script.dispatchEvent(new Event('error'));
      await loading;
      expect(component.gatewayError()).toContain('complete the demo payment');
    } finally {
      shopConfig.paypalClientId = previous;
      script.remove();
      component.ngOnDestroy();
    }
  });

  it('never captures through PayPal in simulation mode even after hosted approval', async () => {
    let callbacks!: Parameters<PaypalSdk['Buttons']>[0];
    Object.defineProperty(window, 'paypal', { value: { Buttons: (options: typeof callbacks) => {
      callbacks = options;
      return { isEligible: () => true, render: async () => {}, close: async () => {} };
    } }, configurable: true });
    const component = new PaypalButton();
    component.container = new ElementRef(document.createElement('div'));
    component.prepare = async () => 20;
    const received = vi.fn();
    component.approved.subscribe(received);
    await component.ngAfterViewInit();
    const actions: PaypalActions = { order: { create: vi.fn(async () => 'PREVIEW'), capture: vi.fn() } };
    await callbacks.createOrder({}, actions);
    await callbacks.onApprove({ orderID: 'PREVIEW' }, actions);
    expect(actions.order.capture).not.toHaveBeenCalled();
    expect(received).toHaveBeenCalledWith({ transactionId: expect.stringMatching(/^SIM-/), amountUsd: 20 });
    component.ngOnDestroy();
  });

  it('keeps order and amount validation before confirming a simulated payment', async () => {
    const component = new PaypalButton();
    component.prepare = vi.fn().mockRejectedValueOnce(new Error('Stock unavailable')).mockResolvedValueOnce(0);
    const received = vi.fn();
    component.approved.subscribe(received);
    await component.simulate(new Event('click', { cancelable: true }));
    expect(component.simulationError()).toBe('Stock unavailable');
    await component.simulate(new Event('click', { cancelable: true }));
    expect(received).not.toHaveBeenCalled();
    expect(component.simulationDone()).toBe(false);
    component.ngOnDestroy();
  });
});

import { describe, it, expect, vi } from 'vitest';
import { ElementRef } from '@angular/core';
import { SandboxPaymentDialog } from './sandbox-payment-dialog';

function makeDialog() {
  const component = new SandboxPaymentDialog();
  component.dialog = new ElementRef({ showModal: vi.fn(), close: vi.fn() } as unknown as HTMLDialogElement);
  return component;
}

describe('Shared Sandbox card payment', () => {
  it('opens the simulated card entry directly', async () => {
    const dialog = makeDialog();
    const result = dialog.open(10, vi.fn());
    expect(dialog.entering()).toBe(true);
    expect(dialog.paymentMethod()).toBe('card');
    dialog.cancel();
    expect(await result).toBe(false);
  });
  it('does not mark a request paid when the user cancels', async () => {
    const dialog = makeDialog();
    const commit = vi.fn();
    const result = dialog.open(10, commit);
    dialog.cancel();
    expect(await result).toBe(false);
    expect(commit).not.toHaveBeenCalled();
  });

  it('only saves after PayPal approves the payment', async () => {
    const dialog = makeDialog();
    const commit = vi.fn(async () => {});
    const result = dialog.open(10, commit);
    expect(await dialog.prepare()).toBe(14.1);
    expect(commit).not.toHaveBeenCalled();
    await dialog.approved({ transactionId: 'SANDBOX', amountUsd: 14.1 });
    expect(await result).toBe(true);
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('retries a failed save without creating another card charge', async () => {
    const dialog = makeDialog();
    const commit = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
    const result = dialog.open(10, commit);
    await dialog.approved({ transactionId: 'SANDBOX', amountUsd: 14.1 });
    expect(dialog.error()).toContain('without paying again');
    await expect(dialog.prepare()).rejects.toThrow();
    dialog.cancel();
    expect(dialog.active()).toBe(true);
    await dialog.save();
    expect(await result).toBe(true);
    expect(commit).toHaveBeenCalledTimes(2);
  });

  it('rejects invalid amounts before opening the card form', async () => {
    const dialog = makeDialog();
    for (const amount of [0, -1, NaN, Infinity]) {
      await expect(dialog.open(amount, vi.fn())).rejects.toThrow('Invalid');
    }
    expect(dialog.dialog.nativeElement.showModal).not.toHaveBeenCalled();
  });
});

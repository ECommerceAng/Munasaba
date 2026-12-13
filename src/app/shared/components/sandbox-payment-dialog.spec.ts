import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ElementRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LanguageService } from '@core/i18n/language.service';
import { SandboxPaymentDialog } from './sandbox-payment-dialog';

function makeDialog() {
  const component = new SandboxPaymentDialog();
  component.dialog = new ElementRef({ showModal: vi.fn(), close: vi.fn() } as unknown as HTMLDialogElement);
  return component;
}

describe('Shared Sandbox card payment', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'paypal', { value: { Buttons: () => ({ isEligible: () => true, render: async () => {}, close: async () => {} }) }, configurable: true });
  });
  afterEach(() => { Reflect.deleteProperty(window, 'paypal'); });
  it('uses the selected site language for both PayPal checkout and demo completion', () => {
    TestBed.configureTestingModule({ imports: [SandboxPaymentDialog] });
    const fixture = TestBed.createComponent(SandboxPaymentDialog);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    Object.defineProperties(component.dialog.nativeElement, {
      showModal: { value: vi.fn(), configurable: true },
      close: { value: vi.fn(), configurable: true },
    });
    const language = TestBed.inject(LanguageService);
    const previous = language.lang();
    try {
      language.setLanguage('en');
      void component.open(10, vi.fn());
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      expect(root.textContent).toContain('PayPal checkout');
      expect(root.textContent).toContain('Continue to PayPal');
      component.entering.set(true);
      fixture.detectChanges();
      expect(root.textContent).toContain('Complete demo payment');
      expect(root.textContent).not.toMatch(/[\u0600-\u06ff]/);
      language.setLanguage('ar');
      fixture.detectChanges();
      expect(root.textContent).toContain('الدفع عبر PayPal');
      expect(root.textContent).toContain('إكمال الدفع التجريبي');
    } finally { component.cancel(); language.setLanguage(previous); }
  });
  it('does not mark a request paid when the user cancels', async () => {
    const dialog = makeDialog();
    const commit = vi.fn();
    const result = dialog.open(10, commit);
    dialog.cancel();
    expect(await result).toBe(false);
    expect(commit).not.toHaveBeenCalled();
  });

  it('commits the request once when demo completion is clicked inside the PayPal dialog', async () => {
    TestBed.configureTestingModule({ imports: [SandboxPaymentDialog] });
    const fixture = TestBed.createComponent(SandboxPaymentDialog);
    fixture.detectChanges();
    const dialog = fixture.componentInstance;
    Object.defineProperties(dialog.dialog.nativeElement, {
      showModal: { value: vi.fn(), configurable: true },
      close: { value: vi.fn(), configurable: true },
    });
    const commit = vi.fn(async () => {});
    const result = dialog.open(100, commit);
    dialog.entering.set(true);
    fixture.detectChanges();
    const complete: HTMLButtonElement = fixture.nativeElement.querySelector('.demo-complete');
    complete.click();
    complete.click();
    expect(await result).toBe(true);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(dialog.receipt()).toEqual({ transactionId: expect.stringMatching(/^SIM-/), amountUsd: 141 });
    expect(dialog.active()).toBe(false);
    fixture.destroy();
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

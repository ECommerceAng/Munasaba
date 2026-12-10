import { Component, ElementRef, NgZone, OnInit, inject, output, viewChild } from '@angular/core';
import { environment } from '../../../../../environments/environment';

declare global {
  interface Window {
    grecaptcha?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => number;
      reset: (id?: number) => void;
    };
    onRecaptchaLoad?: () => void;
  }
}

let scriptLoading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.grecaptcha?.render) return Promise.resolve();
  scriptLoading ??= new Promise((resolve) => {
    window.onRecaptchaLoad = () => resolve();
    const s = document.createElement('script');
    s.src = 'https://www.google.com/recaptcha/api.js?onload=onRecaptchaLoad&render=explicit';
    s.async = true;
    document.head.appendChild(s);
  });
  return scriptLoading;
}

/**
 * Google reCAPTCHA v2 "I'm not a robot" checkbox.
 * Emits the token when solved, or '' when it expires.
 * (Student project: the token is only checked in the browser, a real app verifies it on a server.)
 */
@Component({
  selector: 'app-recaptcha',
  standalone: false,
  template: '<div #box></div>',
})
export class Recaptcha implements OnInit {
  readonly solved = output<string>();
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  private readonly zone = inject(NgZone);
  private widgetId?: number;

  async ngOnInit(): Promise<void> {
    await loadScript();
    this.widgetId = window.grecaptcha!.render(this.box().nativeElement, {
      sitekey: environment.recaptchaSiteKey,
      callback: (token: string) => this.zone.run(() => this.solved.emit(token)),
      'expired-callback': () => this.zone.run(() => this.solved.emit('')),
    });
  }

  reset(): void {
    window.grecaptcha?.reset(this.widgetId);
    this.solved.emit('');
  }
}

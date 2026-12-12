import { Injectable, signal } from '@angular/core';

export interface ConfirmationRequest {
  title: string;
  message: string;
  confirmLabel: string;
  tone?: 'danger' | 'warning';
}

@Injectable({ providedIn: 'root' })
export class ConfirmationService {
  readonly request = signal<ConfirmationRequest | null>(null);
  private resolveRequest: ((confirmed: boolean) => void) | null = null;

  confirm(request: ConfirmationRequest): Promise<boolean> {
    if (this.resolveRequest) this.respond(false);
    this.request.set(request);
    return new Promise((resolve) => {
      this.resolveRequest = resolve;
    });
  }

  respond(confirmed: boolean): void {
    const resolve = this.resolveRequest;
    this.resolveRequest = null;
    this.request.set(null);
    resolve?.(confirmed);
  }
}

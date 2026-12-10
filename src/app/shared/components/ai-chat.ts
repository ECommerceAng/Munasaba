import {
  Component,
  ComponentRef,
  Type,
  ViewChild,
  ViewContainerRef,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';

/**
 * Floating AI assistant on every page. It lazily loads the admin or user assistant (the same
 * components as /admin/assistant and /ai/assistant) in chat mode, so the rules stay in one place.
 */
@Component({
  selector: 'app-ai-chat',
  standalone: false,
  templateUrl: './ai-chat.html',
  styleUrl: './ai-chat.scss',
})
export class AiChat {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  @ViewChild('host', { read: ViewContainerRef, static: true }) private host!: ViewContainerRef;

  readonly open = signal(false);
  readonly loading = signal(false);
  readonly failed = signal('');
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  /** Active accounts only, and not on the full assistant pages. */
  readonly visible = computed(
    () => this.auth.accountActive() && !/^\/(admin|ai)\/assistant/.test(this.url()),
  );
  private ref: ComponentRef<unknown> | null = null;
  private loadedFor = '';

  constructor() {
    // A different account signs in: start a fresh assistant for its role.
    effect(() => {
      const who = `${this.auth.profile()?.id ?? ''}:${this.auth.role() ?? ''}`;
      if (this.loadedFor && who !== this.loadedFor) {
        this.ref?.destroy();
        this.ref = null;
        this.loadedFor = '';
        this.open.set(false);
      }
    });
  }

  async toggle() {
    this.open.update((v) => !v);
    if (this.open() && !this.ref && !this.loading()) await this.load();
  }

  private async load() {
    this.loading.set(true);
    this.failed.set('');
    try {
      // The module file is imported first: it gives the non-standalone component its template scope.
      const component: Type<unknown> = this.auth.isAdmin()
        ? (await import('../../features/admin/admin-module'),
          (await import('../../features/admin/pages/admin-assistant')).AdminAssistant)
        : (await import('../../features/ai/ai-module'),
          (await import('../../features/ai/pages/user-assistant')).UserAssistantPage);
      this.ref = this.host.createComponent(component);
      this.ref.setInput('compact', true);
      this.loadedFor = `${this.auth.profile()?.id ?? ''}:${this.auth.role() ?? ''}`;
    } catch {
      this.failed.set('The assistant could not be loaded. Try again.');
    } finally {
      this.loading.set(false);
    }
  }
}

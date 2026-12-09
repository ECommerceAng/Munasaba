import { Component, computed, input } from '@angular/core';
import { PASSWORD_RULES, passwordScore } from '@shared/validators/password.validator';

/** Coloured bar + checklist under the password field. */
@Component({
  selector: 'app-password-strength',
  standalone: false,
  template: `
    @if (value()) {
      <div class="meter">
        <div class="bar" [style.width.%]="score() * 20" [attr.data-level]="level()"></div>
      </div>
      <p class="label" [attr.data-level]="level()">{{ labels[level()] }}</p>
    }
    <ul class="rules">
      @for (rule of rules; track rule.key) {
        <li [class.ok]="rule.test(value())">{{ rule.test(value()) ? '✓' : '•' }} {{ rule.label }}</li>
      }
    </ul>
  `,
  styles: `
    .meter { height: 6px; background: var(--color-border); border-radius: 999px; overflow: hidden; }
    .bar { height: 100%; transition: width 0.2s; background: var(--color-danger); }
    .bar[data-level='medium'] { background: #f59e0b; }
    .bar[data-level='strong'] { background: var(--color-success); }
    .label { margin: 0.25rem 0; font-size: 0.8rem; color: var(--color-danger); }
    .label[data-level='medium'] { color: #b45309; }
    .label[data-level='strong'] { color: var(--color-success); }
    .rules { list-style: none; padding: 0; margin: 0.25rem 0 0; font-size: 0.8rem; color: var(--color-muted); }
    .rules li.ok { color: var(--color-success); }
  `,
})
export class PasswordStrength {
  readonly value = input('');
  protected readonly rules = PASSWORD_RULES;
  protected readonly labels = { weak: 'Weak', medium: 'Medium', strong: 'Strong' } as const;
  protected readonly score = computed(() => passwordScore(this.value()));
  protected readonly level = computed(() =>
    this.score() >= 5 ? 'strong' : this.score() >= 3 ? 'medium' : 'weak',
  );
}

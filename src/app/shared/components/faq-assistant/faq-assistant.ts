import { Component, computed, inject, signal } from '@angular/core';
import { LanguageService } from '@core/i18n/language.service';
import { FaqItem } from '@core/support/faq.data';
import { FaqService } from '@core/support/faq.service';

/** Floating help button that answers questions from the local FAQ list. */
@Component({
  selector: 'app-faq-assistant',
  standalone: false,
  templateUrl: './faq-assistant.html',
  styleUrl: './faq-assistant.scss',
})
export class FaqAssistant {
  private readonly faq = inject(FaqService);
  protected readonly language = inject(LanguageService);

  protected readonly open = signal(false);
  protected readonly query = signal('');
  protected readonly selected = signal<FaqItem | null>(null);

  protected readonly results = computed(() => this.faq.search(this.query()));
  protected readonly popular = this.faq.all.slice(0, 4);

  protected onInput(value: string): void {
    this.query.set(value);
    this.selected.set(null);
  }
}

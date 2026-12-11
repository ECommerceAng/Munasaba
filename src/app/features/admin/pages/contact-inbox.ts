import { Component, DestroyRef, ElementRef, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { ContactMessage, ContactMessagesService } from '@core/api/contact-messages.service';

export function contactContent(value: unknown): { name: string; email: string; text: string } {
  const fallback = { name: 'Unknown sender', email: 'Not provided', text: typeof value === 'string' ? value : 'Message unavailable' };
  if (typeof value !== 'string') return fallback;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fallback;
    const content = parsed as Record<string, unknown>;
    const field = (key: string, alternative: string) => typeof content[key] === 'string' && (content[key] as string).trim() ? content[key] as string : alternative;
    return { name: field('name', fallback.name), email: field('email', fallback.email), text: field('text', 'Message unavailable') };
  } catch { return fallback; }
}

@Component({ selector: 'app-admin-contact-inbox', standalone: false, templateUrl: './contact-inbox.html', styleUrl: './contact-inbox.scss' })
export class ContactInbox implements OnInit {
  @ViewChild('messageDialog') private dialog?: ElementRef<HTMLDialogElement>;
  private readonly api = inject(ContactMessagesService);
  private readonly destroyRef = inject(DestroyRef);
  readonly messages = signal<ContactMessage[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly actionError = signal('');
  readonly saving = signal(false);
  readonly loaded = signal(false);
  readonly selected = signal<ContactMessage | null>(null);
  readonly query = signal('');
  readonly status = signal('');
  readonly page = signal(1);
  readonly pageSize = 8;
  readonly unread = computed(() => this.messages().filter(message => message.isRead !== true).length);
  readonly filtered = computed(() => {
    const query = this.query().trim().toLowerCase();
    return this.messages().filter(message => (!this.status() || (this.status() === 'read' ? message.isRead === true : message.isRead !== true)) &&
      (!query || [message.title, ...Object.values(contactContent(message.message))].some(value => String(value ?? '').toLowerCase().includes(query))));
  });
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.filtered().length / this.pageSize)));
  readonly currentPage = computed(() => Math.min(this.page(), this.pageCount()));
  readonly visible = computed(() => this.filtered().slice((this.currentPage() - 1) * this.pageSize, this.currentPage() * this.pageSize));
  readonly content = contactContent;
  ngOnInit(): void { void this.load(); }
  async load(): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true); this.error.set('');
    try {
      const messages = await this.api.inbox();
      if (!this.destroyRef.destroyed) { this.messages.set(messages); this.loaded.set(true); }
    } catch { if (!this.destroyRef.destroyed) this.error.set('Contact messages could not be loaded. Check your admin session and try again.'); }
    finally { if (!this.destroyRef.destroyed) this.loading.set(false); }
  }
  search(value: string): void { this.query.set(value); this.page.set(1); }
  filter(value: string): void { this.status.set(value); this.page.set(1); }
  view(message: ContactMessage): void { if (this.saving()) return; this.selected.set(message); this.actionError.set(''); this.dialog?.nativeElement.showModal?.(); }
  close(): void { if (this.saving()) return; this.dialog?.nativeElement.close?.(); this.selected.set(null); this.actionError.set(''); }
  async markRead(): Promise<void> {
    const message = this.selected();
    if (!message || message.isRead === true || this.saving()) return;
    this.saving.set(true); this.actionError.set('');
    try {
      await this.api.read(message.id);
      if (!this.destroyRef.destroyed) {
        this.messages.update(rows => rows.map(row => row.id === message.id ? { ...row, isRead: true } : row));
        this.selected.set({ ...message, isRead: true });
      }
    } catch { if (!this.destroyRef.destroyed) this.actionError.set('Could not mark this message as read. Please try again.'); }
    finally { if (!this.destroyRef.destroyed) this.saving.set(false); }
  }
  date(value: string): string { const date = new Date(value); return Number.isFinite(date.getTime()) ? date.toLocaleString('en-GB') : 'Date unavailable'; }
}

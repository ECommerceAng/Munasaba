import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { SharedModule } from '@shared/shared-module';
import { ContactMessage, ContactMessagesService } from '@core/api/contact-messages.service';
import { ContactInbox, contactContent } from './contact-inbox';

describe('Admin contact inbox', () => {
  const message = { id: '1', userId: 'platform-support', type: 'support-message', title: 'Help with rental', message: JSON.stringify({ name: 'Sender', email: 'sender@example.com', text: 'Please check my rental.' }), isRead: false, createdAt: '2026-12-10' } as ContactMessage;
  let api: { inbox: ReturnType<typeof vi.fn>; read: ReturnType<typeof vi.fn> };
  beforeEach(async () => {
    api = { inbox: vi.fn().mockResolvedValue([message]), read: vi.fn().mockResolvedValue({}) };
    await TestBed.configureTestingModule({ declarations: [ContactInbox], imports: [SharedModule, FormsModule], providers: [{ provide: ContactMessagesService, useValue: api }] }).compileComponents();
  });
  function create() { return TestBed.createComponent(ContactInbox); }
  it('loads service messages and filters sender, body and read state', async () => {
    const fixture = create(); const page = fixture.componentInstance;
    await page.load(); fixture.detectChanges();
    page.search('SENDER@EXAMPLE.COM'); expect(page.filtered()).toHaveLength(1);
    page.filter('read'); expect(page.filtered()).toHaveLength(0);
    expect(fixture.nativeElement.querySelector('.message-card')).not.toBeNull();
  });
  it('updates read state only after the service confirms success', async () => {
    const page = create().componentInstance;
    await page.load(); page.view(message); await page.markRead();
    expect(api.read).toHaveBeenCalledWith('1'); expect(page.unread()).toBe(0); expect(page.selected()?.isRead).toBe(true);
  });
  it('retains unread state when saving fails', async () => {
    api.read.mockRejectedValue(new Error('offline'));
    const page = create().componentInstance;
    await page.load(); page.view(message); await page.markRead();
    expect(page.unread()).toBe(1); expect(page.actionError()).toContain('Could not mark');
  });
  it('shows load failure separately from an empty inbox', async () => {
    api.inbox.mockRejectedValue(new Error('offline'));
    const page = create().componentInstance; await page.load();
    expect(page.loaded()).toBe(false); expect(page.error()).toContain('could not be loaded'); expect(page.loading()).toBe(false);
  });
  it('handles null JSON, plain text and incomplete message payloads', () => {
    expect(contactContent('null').name).toBe('Unknown sender');
    expect(contactContent('Plain message').text).toBe('Plain message');
    expect(contactContent('{"name":"Sender"}').text).toBe('Message unavailable');
  });
});

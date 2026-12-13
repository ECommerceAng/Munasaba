import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { accountSession } from '@core/auth/account-access.testing';
import { AiSessionsApiService } from '@core/api/ai-sessions-api.service';
import { LanguageService } from '@core/i18n/language.service';
import { AiSession, newAiSession } from '../data-access/event.model';
import { EventAiHistory } from './event-ai-history';

describe('Per-event saved AI analysis viewer', () => {
  const record = (id: string, output: object, featureType = 'feasibility'): AiSession => ({
    ...newAiSession({ userId: '1', eventId: 'e1', featureType, title: 'Analysis', input: { guests: 50 }, output }), id,
  });
  function setup(api: { forEvent: ReturnType<typeof vi.fn> }) {
    const session = accountSession();
    TestBed.configureTestingModule({ imports: [EventAiHistory], providers: [
      { provide: AuthService, useValue: session.auth }, { provide: AiSessionsApiService, useValue: api },
    ] });
    TestBed.inject(LanguageService).setLanguage('en');
    const fixture = TestBed.createComponent(EventAiHistory);
    fixture.componentRef.setInput('eventId', 'e1');
    fixture.detectChanges();
    return { fixture, session, root: fixture.nativeElement as HTMLElement };
  }
  it('opens complete readable results and a schedule without exposing internal identifiers', async () => {
    const summary = 'A complete explanation. '.repeat(20);
    const api = { forEvent: vi.fn(() => of([record('a', { summary, score: 80, productId: 'secret-product', dataReferences: [{ id: 'secret-reference' }], slots: [{ title: 'Welcome', startTime: '09:00', endTime: '09:30', speaker: 'Amal' }] }, 'schedule-generator')])) };
    const { fixture, root } = setup(api);
    await fixture.whenStable(); fixture.detectChanges();
    expect(api.forEvent).toHaveBeenCalledWith('e1');
    root.querySelector<HTMLButtonElement>('.analysis-card button')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.analysis-summary')?.textContent).toContain(summary.trim());
    expect(root.querySelector('table')?.textContent).toContain('Welcome');
    expect(root.querySelector('table')?.textContent).toContain('09:00–09:30');
    expect(root.textContent).not.toContain('secret-product');
    expect(root.textContent).not.toContain('secret-reference');
    fixture.destroy();
  });
  it('clears previous-event data and ignores its late request after switching events', async () => {
    const late = new Subject<AiSession[]>();
    const api = { forEvent: vi.fn().mockReturnValueOnce(late).mockReturnValueOnce(of([])) };
    const { fixture, root } = setup(api);
    fixture.componentRef.setInput('eventId', 'e2'); fixture.detectChanges();
    await fixture.whenStable();
    late.next([record('old', { summary: 'Wrong event result' })]); late.complete();
    await fixture.whenStable(); fixture.detectChanges();
    expect(root.textContent).toContain('No saved analyses yet');
    expect(root.textContent).not.toContain('Wrong event result');
    fixture.destroy();
  });
  it('shows a retryable error separately from an empty history', async () => {
    const api = { forEvent: vi.fn().mockReturnValueOnce(throwError(() => new Error('offline'))).mockReturnValueOnce(of([])) };
    const { fixture, root } = setup(api);
    await fixture.whenStable(); fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')).not.toBeNull();
    expect(root.textContent).not.toContain('No saved analyses yet');
    root.querySelector<HTMLButtonElement>('.history-heading button')!.click();
    await fixture.whenStable(); fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')).toBeNull();
    expect(root.textContent).toContain('No saved analyses yet');
    fixture.destroy();
  });
});

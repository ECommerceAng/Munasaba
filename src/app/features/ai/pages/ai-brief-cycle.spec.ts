import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { accountSession } from '@core/auth/account-access.testing';
import { AiService } from '@core/ai/ai.service';
import { AiSessionsApiService } from '@core/api/ai-sessions-api.service';
import { ConfirmationService } from '@shared/components/confirmation-dialog/confirmation.service';
import { EventsService } from '../../events/data-access/events.service';
import { newEvent } from '../../events/data-access/event.model';
import { ProductService } from '../../marketplace/data-access/product.service';
import { EventAiToolsPage } from './event-ai-tools-page';
import { EventAiMode } from '../data-access/event-ai-tools';

// Exercise the practical action required by brief features 13, 16, 17, 20 and 21:
// an analysis stays a preview until the customer saves it to the intended event.
describe('Event AI brief workflow: analyze, review and save', () => {
  const cases: { mode: EventAiMode; path: string; field?: string; data: object }[] = [
    { mode: 'schedule', path: 'schedule-generator', field: 'schedule', data: {
      opening: 'Welcome', sessions: [{ title: 'Planning', speaker: 'Amal' }, { title: 'Discussion', speaker: '' }],
      breaks: ['Coffee'], closing: 'Thank you', tips: [],
    } },
    { mode: 'feasibility', path: 'feasibility', data: {
      score: 80, verdict: 'feasible', summary: 'The meeting is achievable.', challenges: [], budgetIssues: [], resourceGaps: [], nextSteps: ['Verify stock'],
    } },
    { mode: 'layout', path: 'layout-optimizer', field: 'layout', data: {
      summary: 'Keep clear aisles.', accessibility: ['Keep the entrance clear'], safety: ['Keep exits clear'], tips: [],
    } },
    { mode: 'risks', path: 'risk-planner', field: 'risks', data: {
      summary: 'Confirm delivery.', risks: [{ title: 'Delivery delay', category: 'delivery', likelihood: 'medium', impact: 'high', mitigation: 'Confirm the time', backup: 'Reserve an alternative' }],
    } },
    { mode: 'sustainability', path: 'sustainability', field: 'sustainabilityPlan', data: {
      summary: 'Reuse materials.', actions: [{ area: 'materials', action: 'Rent reusable furniture', impact: 'high', cost: 'saves' }],
    } },
  ];

  it.each(cases)('saves $mode to the selected event and its AI history only after review', async test => {
    const session = accountSession('customer', 'customer');
    const event = { ...newEvent('customer'), id: 'event-a', name: 'Conference', guestsCount: 20, budget: 1000, startDate: '2099-05-20', endDate: '2099-05-21' };
    const events = {
      listByUser: vi.fn(() => of([event])),
      ordersFor: vi.fn(() => of([])), rentalsFor: vi.fn(() => of([])), bookingsFor: vi.fn(() => of([])),
      update: vi.fn((_id: string, changes: object) => of({ ...event, ...changes })),
    };
    const history = { save: vi.fn((draft: object) => of({ ...draft, id: 'analysis' })) };
    const ai = { json: vi.fn(async () => ({ data: test.data, model: 'test-model', processingTimeMs: 10 })) };
    TestBed.configureTestingModule({ providers: [
      { provide: ActivatedRoute, useValue: { snapshot: { data: { mode: test.mode }, queryParamMap: convertToParamMap({ eventId: event.id }) } } },
      { provide: AuthService, useValue: session.auth },
      { provide: AiService, useValue: ai },
      { provide: EventsService, useValue: events },
      { provide: ProductService, useValue: { getProducts: () => of([]) } },
      { provide: AiSessionsApiService, useValue: history },
      { provide: ConfirmationService, useValue: { confirm: async () => true } },
    ] });
    const page = TestBed.runInInjectionContext(() => new EventAiToolsPage());
    await page.ngOnInit();
    page.scheduleIn = { startTime: '09:00', endTime: '12:00', sessions: 2, breaks: 1, speakers: 'Amal', notes: '' };
    await page.run();
    expect(page.error()).toBe('');
    expect(page.hasResult()).toBe(true);
    expect(events.update).not.toHaveBeenCalled();
    expect(history.save).not.toHaveBeenCalled();
    await page.save();
    expect(page.error()).toBe('');
    expect(page.saved()).toBe(true);
    if (test.field) {
      expect(events.update).toHaveBeenCalledWith(event.id, expect.objectContaining({ [test.field]: expect.anything() }));
    } else expect(events.update).not.toHaveBeenCalled();
    expect(history.save).toHaveBeenCalledWith(expect.objectContaining({ userId: 'customer', eventId: event.id, featureType: test.path, output: expect.any(Object) }));
  });
});

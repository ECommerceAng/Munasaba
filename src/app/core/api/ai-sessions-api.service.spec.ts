import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { accountSession } from '../auth/account-access.testing';
import { environment } from '../../../environments/environment';
import { newAiSession } from '../../features/events/data-access/event.model';
import { AiSessionsApiService } from './ai-sessions-api.service';

describe('AI history belongs to the current account', () => {
  let session: ReturnType<typeof accountSession>;
  let http: HttpTestingController;
  let api: AiSessionsApiService;
  const url = environment.api.eventPlanning + '/aiSessions';
  const draft = () =>
    newAiSession({
      userId: '1',
      eventId: null,
      featureType: 'equipment-recommendation',
      title: 'Equipment',
      input: { request: 'Chairs' },
      output: { summary: 'Chairs' },
    });
  beforeEach(() => {
    session = accountSession();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: session.auth },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(AiSessionsApiService);
  });
  afterEach(() => http.verify());
  async function request(target: string) {
    let result!: TestRequest;
    await vi.waitFor(() => (result = http.expectOne(target)));
    return result;
  }
  it('filters exact user and feature IDs after the MockAPI substring search', async () => {
    const result = firstValueFrom(api.mine('equipment-recommendation'));
    (await request(url + '?userId=1&featureType=equipment-recommendation')).flush([
      { ...draft(), id: 'own' },
      { ...draft(), id: 'other', userId: '11' },
      { ...draft(), id: 'different', featureType: 'visual-product-search' },
    ]);
    expect((await result).map((s) => s.id)).toEqual(['own']);
  });
  it('blocks another account’s result opened through its ID', async () => {
    const result = firstValueFrom(api.getMine('foreign'));
    const denied = expect(result).rejects.toThrow('does not belong');
    (await request(url + '/foreign')).flush({ ...draft(), userId: '2', id: 'foreign' });
    await denied;
  });
  it('blocks seller history from customer accounts before HTTP', async () => {
    await expect(firstValueFrom(api.mine('seller-assistant'))).rejects.toThrow('role');
    http.expectNone(() => true);
  });
  it('blocks saving history for a supplied foreign user ID', async () => {
    await expect(firstValueFrom(api.save({ ...draft(), userId: '2' }))).rejects.toThrow(
      'does not belong',
    );
    http.expectNone(() => true);
  });
  it('checks event ownership before saving linked analysis', async () => {
    const result = firstValueFrom(api.save({ ...draft(), eventId: 'e2' }));
    const denied = expect(result).rejects.toThrow('own event');
    (await request(environment.api.eventPlanning + '/events/e2')).flush({ userId: '2' });
    await denied;
    http.expectNone(url);
  });
  it('rejects a delayed event response after logout rather than writing history', async () => {
    const result = firstValueFrom(api.save({ ...draft(), eventId: 'e1' }));
    const denied = expect(result).rejects.toThrow();
    const pending = await request(environment.api.eventPlanning + '/events/e1');
    session.user.set(null);
    pending.flush({ userId: '1' });
    await denied;
    http.expectNone(url);
  });
});

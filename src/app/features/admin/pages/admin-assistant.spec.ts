import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AiService } from '@core/ai/ai.service';
import { AuthService } from '@core/auth/auth.service';
import { accountSession } from '@core/auth/account-access.testing';
import { AdminAssistant } from './admin-assistant';
import { AdminUsersApiService, AdminCompaniesApiService } from '../data-access/admin-accounts.service';
import { AdminProductsService } from '../data-access/admin-products.service';
import { AdminServicesService } from '../data-access/admin-services.service';
import { AdminCategoriesService } from '../data-access/admin-categories.service';
import { AdminTransactionsService } from '../data-access/admin-transactions.service';
import { AdminBookingsService } from '../data-access/admin-bookings.service';

describe('Admin remote assistant workflow', () => {
  let assistant: AdminAssistant;
  let session: ReturnType<typeof accountSession>;
  const json = vi.fn();
  const list = vi.fn();
  const update = vi.fn();
  const transactions = vi.fn();
  const company = { id: 'c1', name: 'Gala', email: 'gala@example.test', status: 'approved', phone: '123' };
  beforeEach(() => {
    session = accountSession('admin');
    json.mockReset().mockResolvedValue({ data: { action: 'update', entity: 'company', target: 'Gala', changes: { phone: '456' } } });
    list.mockReset().mockImplementation(() => of([{ ...company }]));
    update.mockReset().mockReturnValue(of({}));
    transactions.mockReset().mockReturnValue(of({ orders: { data: [], failed: true }, rentals: { data: [], failed: false } }));
    TestBed.configureTestingModule({ providers: [
      { provide: AuthService, useValue: session.auth },
      { provide: AiService, useValue: { json } },
      { provide: AdminCompaniesApiService, useValue: { list, update } },
      { provide: AdminUsersApiService, useValue: { list: () => of([]) } },
      { provide: AdminProductsService, useValue: {} },
      { provide: AdminServicesService, useValue: {} },
      { provide: AdminCategoriesService, useValue: {} },
      { provide: AdminTransactionsService, useValue: { load: transactions } },
      { provide: AdminBookingsService, useValue: {} },
    ] });
    assistant = TestBed.runInInjectionContext(() => new AdminAssistant());
    assistant.request = 'Change Gala phone to 456';
  });
  it('proposes an update and requires confirmation before writing', async () => {
    await assistant.ask();
    expect(assistant.pending()?.title).toContain('123 → 456');
    expect(update).not.toHaveBeenCalled();
    await assistant.confirm();
    expect(update).toHaveBeenCalledOnce();
  });
  it('blocks stale record changes and clears the old proposal', async () => {
    await assistant.ask();
    list.mockReturnValue(of([{ ...company, phone: '789' }]));
    await assistant.confirm();
    expect(update).not.toHaveBeenCalled();
    expect(assistant.error()).toContain('record changed');
    expect(assistant.pending()).toBeNull();
  });
  it('passes only user requests as follow-up context to the remote model', async () => {
    await assistant.ask();
    assistant.request = 'Actually change it to 789';
    await assistant.ask();
    const context = JSON.parse(json.mock.calls[1][1]);
    expect(context.previousRequests).toEqual(['Change Gala phone to 456']);
    expect(JSON.stringify(context)).not.toContain('gala@example.test');
    expect(list).toHaveBeenCalledTimes(2);
  });
  it('blocks confirmation when the administrator account changes', async () => {
    await assistant.ask();
    session.user.set({ ...session.user()!, id: 'another-admin' });
    await assistant.confirm();
    expect(update).not.toHaveBeenCalled();
    expect(assistant.error()).toContain('account changed');
  });
  it('does not turn a failed monitoring source into zero results', async () => {
    json.mockResolvedValue({ data: { action: 'find', entity: 'order' } });
    await assistant.ask();
    expect(assistant.error()).toContain('Could not load orders');
    expect(assistant.rows()).toBeNull();
  });
  it('makes no remote request for a non-admin session', async () => {
    session.user.set({ ...session.user()!, role: 'customer' });
    await assistant.ask();
    expect(json).not.toHaveBeenCalled();
  });
  it('limits a provider update to provider accounts even when a customer has the same name', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [
      { provide: AuthService, useValue: session.auth },
      { provide: AiService, useValue: { json } },
      { provide: AdminUsersApiService, useValue: { list: () => of([
        { id: 'customer', fullName: 'Ahmad', email: 'customer@example.test', role: 'customer', status: 'active' },
        { id: 'provider', fullName: 'Ahmad', email: 'provider@example.test', role: 'serviceProvider', status: 'pending' },
      ]) } },
      { provide: AdminCompaniesApiService, useValue: {} },
      { provide: AdminProductsService, useValue: {} },
      { provide: AdminServicesService, useValue: {} },
      { provide: AdminCategoriesService, useValue: {} },
      { provide: AdminTransactionsService, useValue: {} },
      { provide: AdminBookingsService, useValue: {} },
    ] });
    assistant = TestBed.runInInjectionContext(() => new AdminAssistant());
    assistant.request = 'Approve provider Ahmad';
    json.mockResolvedValue({ data: { action: 'set-status', entity: 'provider', target: 'Ahmad', status: 'approved' } });
    await assistant.ask();
    expect(assistant.pending()?.title).toContain('#provider');
    expect(assistant.choices()).toBeNull();
  });
});

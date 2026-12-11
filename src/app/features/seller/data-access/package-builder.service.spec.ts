import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AiService } from '@core/ai/ai.service';
import { AiSessionsApiService } from '@core/api/ai-sessions-api.service';
import { PackagesApiService } from '@core/api/packages-api.service';
import { AuthService } from '@core/auth/auth.service';
import { accountSession } from '@core/auth/account-access.testing';
import { PackageBuilderService } from './package-builder.service';

describe('Remote package builder validation', () => {
  let builder: PackageBuilderService;
  let session: ReturnType<typeof accountSession>;
  const json = vi.fn();
  const save = vi.fn();
  const owned = vi.fn();
  const data = () => ({ name: 'Wedding seating', description: 'Five chairs for one day.', serviceIds: [], productItems: [{ productId: 'chair', quantity: 5 }], rationale: 'Available seating.' });
  beforeEach(() => {
    session = accountSession('equipmentOwner');
    json.mockReset().mockResolvedValue({ data: data(), model: 'remote-test' });
    save.mockReset().mockReturnValue(of({ id: 'session' }));
    owned.mockReset().mockResolvedValue({ actor: session.user(), company: { id: 'c1', name: 'Supplier' }, services: [], products: [{ id: 'chair', name: 'Chair', status: 'active', quantity: 10, offerType: 'rent', dailyRentalPrice: 2 }], categories: [], availability: [] });
    TestBed.configureTestingModule({ providers: [
      { provide: AiService, useValue: { json } },
      { provide: AiSessionsApiService, useValue: { save } },
      { provide: PackagesApiService, useValue: { owned } },
      { provide: AuthService, useValue: session.auth },
    ] });
    builder = TestBed.inject(PackageBuilderService);
  });
  it('builds equipment-only reception without requiring a venue and computes the catalog total', async () => {
    const proposal = await builder.generate('Equipment-only wedding reception, no venue or catering', 5, '2099-05-20', 20, 'Wedding');
    expect(proposal.price).toBe(10);
    expect(proposal.assumptions).toContain('Equipment rental is estimated for one day.');
    expect(JSON.parse(json.mock.calls[0][1]).event.type).toBe('Wedding');
    expect(save).toHaveBeenCalledOnce();
  });
  it('does not infer a venue requirement from reception alone', async () => {
    await expect(builder.generate('Wedding reception chairs', 5, '2099-05-20', null)).resolves.toBeTruthy();
  });
  it('rejects excess quantities instead of silently dropping them', async () => {
    json.mockResolvedValue({ data: { ...data(), productItems: [{ productId: 'chair', quantity: 11 }] } });
    await expect(builder.generate('Equipment-only wedding', 5, '2099-05-20', null)).rejects.toThrow('invalid quantity');
    expect(save).not.toHaveBeenCalled();
  });
  it('reports the exact budget gap', async () => {
    await expect(builder.generate('Equipment-only wedding', 5, '2099-05-20', 5)).rejects.toThrow('exceeding your budget by 5.000');
    expect(save).not.toHaveBeenCalled();
  });
  it('rejects impossible dates before making an API request', async () => {
    await expect(builder.generate('Equipment-only wedding', 5, '2099-02-30', null)).rejects.toThrow('event date');
    expect(json).not.toHaveBeenCalled();
  });
  it('does not save a suggestion after the account changes during inference', async () => {
    json.mockImplementation(async () => { session.user.set({ ...session.user()!, id: 'other' }); return { data: data() }; });
    await expect(builder.generate('Equipment-only wedding', 5, '2099-05-20', null)).rejects.toThrow('account changed');
    expect(save).not.toHaveBeenCalled();
  });
  it('rejects invented service IDs', async () => {
    json.mockResolvedValue({ data: { ...data(), serviceIds: ['foreign'] } });
    await expect(builder.generate('Equipment-only wedding', 5, '2099-05-20', null)).rejects.toThrow('excluded service');
  });
});

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { SharedModule } from '@shared/shared-module';
import { AppUser } from '@core/models/user.model';
import { of, throwError } from 'rxjs';
import { AdminUsersApiService } from '../data-access/admin-accounts.service';
import { AdminCustomerRegistrationService } from '../data-access/admin-customer-registration.service';
import { ManageUsers } from './manage-users';

describe('Manage service providers page', () => {
  const provider = { id: '2', fullName: 'Provider', role: 'serviceProvider', status: 'pending', email: 'provider@example.com' } as AppUser;
  let accounts: { list: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn>; removeServiceProviderIfUnused: ReturnType<typeof vi.fn> };
  let registration: { configured: boolean; pendingEmailAddress: string; lastEmailError: string; create: ReturnType<typeof vi.fn> };
  beforeEach(async () => {
    accounts = { list: vi.fn(() => of([provider, { ...provider, id: '1', role: 'customer' }])), update: vi.fn(), removeServiceProviderIfUnused: vi.fn() };
    registration = { configured: true, pendingEmailAddress: '', lastEmailError: '', create: vi.fn() };
    await TestBed.configureTestingModule({ declarations: [ManageUsers], imports: [SharedModule, FormsModule, ReactiveFormsModule], providers: [
      { provide: ActivatedRoute, useValue: { snapshot: { data: { accountRole: 'serviceProvider' } } } },
      { provide: AdminUsersApiService, useValue: accounts }, { provide: AdminCustomerRegistrationService, useValue: registration },
    ] }).compileComponents();
  });
  function create() { const fixture = TestBed.createComponent(ManageUsers); fixture.detectChanges(); return fixture; }
  it('shows only existing providers and does not allow creation', async () => {
    const fixture = create(); const page = fixture.componentInstance;
    expect(page.users().map((user) => user.id)).toEqual(['2']);
    expect(fixture.nativeElement.textContent).toContain('Manage service providers');
    const buttons = Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
    expect(buttons.some((button) => button.textContent?.includes('Add service provider'))).toBe(false);
    expect(fixture.nativeElement.querySelector('#create-customer-title')).toBeNull();
    page.startCreate(); await page.create(); expect(page.creating()).toBe(false); expect(registration.create).not.toHaveBeenCalled();
  });
  it('approves and suspends existing provider profiles without creating accounts', () => {
    const page = create().componentInstance; page.open(provider);
    accounts.update.mockReturnValue(of({ ...provider, status: 'approved' })); page.setStatus('approved');
    expect(accounts.update).toHaveBeenCalledWith('2', { status: 'approved' });
    page.setStatus('suspended'); expect(accounts.update).toHaveBeenCalledWith('2', { status: 'suspended' });
    expect(registration.create).not.toHaveBeenCalled();
  });
  it('preserves referenced provider accounts when protected deletion is blocked', () => {
    const page = create().componentInstance; page.open(provider, 'delete');
    accounts.removeServiceProviderIfUnused.mockReturnValue(throwError(() => new Error('This provider owns a company and cannot be deleted.')));
    page.confirmDelete(); expect(page.users().length).toBe(1); expect(page.saveError()).toContain('cannot be deleted');
  });
});

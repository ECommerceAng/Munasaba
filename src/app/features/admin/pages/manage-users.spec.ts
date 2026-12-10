import { TestBed } from '@angular/core/testing';
import { AdminUsersApiService as UsersApiService } from '../data-access/admin-accounts.service';
import { AppUser } from '@core/models/user.model';
import { SharedModule } from '@shared/shared-module';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { of, Subject, throwError } from 'rxjs';
import { ManageUsers } from './manage-users';
import { AdminCustomerRegistrationService } from '../data-access/admin-customer-registration.service';

describe('ManageUsers', () => {
  const customer = { id: '1', fullName: 'Alice Customer', email: 'alice@example.com', phone: '+962 790000000', role: 'customer', status: 'active', createdAt: '2026-01-01' } as AppUser;
  const supplier = { ...customer, id: '2', role: 'serviceProvider' } as AppUser;
  let api: { list: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> };
  let registration: { configured: boolean; pendingEmailAddress: string; lastEmailError: string; create: ReturnType<typeof vi.fn>; retryEmail: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    api = { list: vi.fn(() => of([customer, supplier])), update: vi.fn(), create: vi.fn(), remove: vi.fn() };
    registration = { configured: true, pendingEmailAddress: '', lastEmailError: '', create: vi.fn(), retryEmail: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [SharedModule, FormsModule, ReactiveFormsModule], declarations: [ManageUsers],
      providers: [{ provide: UsersApiService, useValue: api }, { provide: AdminCustomerRegistrationService, useValue: registration }],
    }).compileComponents();
  });

  function create() {
    const fixture = TestBed.createComponent(ManageUsers);
    fixture.detectChanges();
    return fixture;
  }

  it('renders customers only and searches and filters them', () => {
    const fixture = create();
    const page = fixture.componentInstance;
    expect(page.users().map((user) => user.id)).toEqual(['1']);
    page.search('ALICE@EXAMPLE.COM');
    expect(page.filtered().length).toBe(1);
    page.filterStatus('suspended');
    expect(page.filtered()).toEqual([]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No customers match your filters.');
    page.open(supplier);
    expect(page.selected()).toBeNull();
  });

  it('validates details and updates only editable contact fields', () => {
    const page = create().componentInstance;
    page.open(customer);
    page.form.setValue({ fullName: '   ', phone: 'invalid phone' });
    page.saveDetails();
    expect(api.update).not.toHaveBeenCalled();
    api.update.mockReturnValue(of({ ...customer, fullName: 'Updated' }));
    page.form.setValue({ fullName: ' Updated ', phone: '+962 791111111' });
    page.saveDetails();
    expect(api.update).toHaveBeenCalledWith('1', { fullName: 'Updated', phone: '+962 791111111' });
    expect(page.users()[0].fullName).toBe('Updated');
  });

  it('waits for suspension to succeed and blocks duplicate saves', () => {
    const pending = new Subject<AppUser>();
    api.update.mockReturnValue(pending);
    const page = create().componentInstance;
    page.open(customer);
    page.setStatus('suspended');
    page.setStatus('suspended');
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(page.users()[0].status).toBe('active');
    pending.next({ ...customer, status: 'suspended' });
    pending.complete();
    expect(page.suspendedCount()).toBe(1);
    expect(page.saving()).toBe(false);
    api.update.mockReturnValue(of(customer));
    page.setStatus('active');
    expect(page.activeCount()).toBe(1);
  });

  it('preserves account data and allows retry after a failed update', () => {
    api.update.mockReturnValue(throwError(() => new Error('offline')));
    const page = create().componentInstance;
    page.open(customer);
    page.setStatus('suspended');
    expect(page.users()[0].status).toBe('active');
    expect(page.saveError()).toContain('could not be updated');
    expect(page.saving()).toBe(false);
  });

  it('shows a load failure rather than a successful empty state', () => {
    api.list.mockReturnValue(throwError(() => new Error('offline')));
    const page = create().componentInstance;
    expect(page.error()).toContain('could not be loaded');
    expect(page.loaded()).toBe(false);
    expect(page.loading()).toBe(false);
  });

  it('creates a customer without requesting a UID or password and rejects duplicate email', async () => {
    const page = create().componentInstance;
    page.startCreate();
    page.form.setValue({ fullName: 'New Customer', phone: '' });
    page.identityForm.setValue({ email: customer.email });
    await page.create();
    expect(registration.create).not.toHaveBeenCalled();
    page.identityForm.setValue({ email: 'new@example.com' });
    registration.create.mockResolvedValue({ user: { ...customer, id: '3', email: 'new@example.com' }, emailSent: true });
    await page.create();
    expect(registration.create).toHaveBeenCalledWith({ fullName: 'New Customer', phone: '', email: 'new@example.com' });
    expect(page.users().length).toBe(2);
    expect(page.creating()).toBe(false);
  });

  it('keeps a created customer and retries email without creating a second account', async () => {
    const page = create().componentInstance;
    page.startCreate(); page.form.setValue({ fullName: 'New Customer', phone: '' }); page.identityForm.setValue({ email: 'new@example.com' });
    registration.create.mockResolvedValue({ user: { ...customer, id: '3', email: 'new@example.com' }, emailSent: false });
    await page.create(); expect(page.pendingEmail()).toBe('new@example.com'); expect(page.users().length).toBe(2);
    registration.retryEmail.mockResolvedValue(undefined); await page.retryCustomerEmail();
    expect(page.pendingEmail()).toBe(''); expect(registration.create).toHaveBeenCalledTimes(1);
  });

  it('has no UID or password input and disables creation until email is configured', () => {
    registration.configured = false;
    const fixture = create(); fixture.componentInstance.startCreate(); fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('dialog');
    expect(dialog.querySelector('[formControlName="firebaseUid"]')).toBeNull();
    expect(dialog.querySelector('input[type="password"]')).toBeNull();
    expect(dialog.querySelector('button[type="submit"]').disabled).toBe(true);
  });

  it('requires explicit delete confirmation and preserves data on failure', () => {
    const page = create().componentInstance;
    page.open(customer);
    page.confirmDelete();
    expect(api.remove).not.toHaveBeenCalled();
    page.deleting.set(true);
    api.remove.mockReturnValue(throwError(() => new Error('offline')));
    page.confirmDelete();
    expect(page.users().length).toBe(1);
    expect(page.saving()).toBe(false);
    api.remove.mockReturnValue(of(customer));
    page.confirmDelete();
    expect(page.users()).toEqual([]);
    expect(page.selected()).toBeNull();
  });

  it('opens the add popup, supports cancel, and separates row actions', () => {
    const fixture = create();
    const page = fixture.componentInstance;
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    dialog.showModal = vi.fn(); dialog.close = vi.fn();
    const buttons = Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
    expect(buttons.some((button) => button.textContent?.trim() === 'Refresh')).toBe(false);
    buttons.find((button) => button.textContent?.includes('Add customer'))!.click();
    expect(dialog.showModal).toHaveBeenCalled();
    expect(page.creating()).toBe(true);
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(page.creating()).toBe(false);
    fixture.nativeElement.querySelector('[aria-label="View Alice Customer"]').click();
    fixture.detectChanges();
    expect(page.mode()).toBe('view');
    expect(fixture.nativeElement.querySelector('[aria-labelledby="customer-detail-title"] form')).toBeNull();
    fixture.nativeElement.querySelector('[aria-label="Edit Alice Customer"]').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[aria-labelledby="customer-detail-title"] form')).not.toBeNull();
    fixture.nativeElement.querySelector('[aria-label="Delete Alice Customer"]').click();
    fixture.detectChanges();
    expect(page.deleting()).toBe(true);
    expect(api.remove).not.toHaveBeenCalled();
  });
});

import { TestBed } from '@angular/core/testing';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { AdminUsersApiService as UsersApiService } from '../data-access/admin-accounts.service';
import { SharedModule } from '@shared/shared-module';
import { AdminCompaniesApiService as CompaniesApiService } from '../data-access/admin-accounts.service';
import { AppUser, Company } from '@core/models/user.model';
import { of, Subject, throwError } from 'rxjs';
import { ManageCompanies } from './manage-companies';

describe('ManageCompanies', () => {
  const company = { id: '1', ownerId: '5', name: 'Occasion Supplies', email: 'office@example.com', status: 'pending', documents: [], location: { city: 'Amman' }, businessHours: {}, createdAt: '2026-01-01' } as unknown as Company;
  let api: { list: ReturnType<typeof vi.fn>; setStatus: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    api = { list: vi.fn(() => of([company])), setStatus: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn() };
    await TestBed.configureTestingModule({
      declarations: [ManageCompanies], imports: [SharedModule, FormsModule, ReactiveFormsModule],
      providers: [{ provide: CompaniesApiService, useValue: api },
        { provide: UsersApiService, useValue: { get: vi.fn(() => of({ id: '5', role: 'serviceProvider' })) } }],
    }).compileComponents();
  });

  function create() {
    const fixture = TestBed.createComponent(ManageCompanies);
    fixture.detectChanges();
    return fixture;
  }

  it('searches, filters, and renders company review details', () => {
    const fixture = create();
    const page = fixture.componentInstance;
    page.search('OFFICE@EXAMPLE.COM');
    expect(page.filtered().length).toBe(1);
    page.filterStatus('approved');
    expect(page.filtered()).toEqual([]);
    page.review(company);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Amman');
    expect(fixture.nativeElement.textContent).toContain('No documents submitted.');
    const details = fixture.nativeElement.querySelector('.detail-dialog') as HTMLDialogElement;
    expect(details.textContent).not.toContain('Approve company');
    expect(details.textContent).not.toContain('Edit company');
    expect(details.querySelector('.delete-area')).toBeNull();
  });

  it('waits for approval to succeed and prevents duplicate requests', () => {
    const pending = new Subject<Company>();
    api.setStatus.mockReturnValue(pending);
    const page = create().componentInstance;
    page.review(company);
    page.setStatus('approved');
    page.setStatus('approved');
    expect(api.setStatus).toHaveBeenCalledExactlyOnceWith('1', 'approved');
    expect(page.companies()[0].status).toBe('pending');
    pending.next({ ...company, status: 'approved' });
    pending.complete();
    expect(page.selected()?.status).toBe('approved');
    expect(page.companies()[0].status).toBe('approved');
    expect(page.saving()).toBe(false);
    api.setStatus.mockReturnValue(of({ ...company, status: 'suspended' }));
    page.setStatus('suspended');
    expect(page.selected()?.status).toBe('suspended');
  });

  it('keeps the current status on failure and permits a retry', () => {
    api.setStatus.mockReturnValue(throwError(() => new Error('offline')));
    const page = create().componentInstance;
    page.review(company);
    page.setStatus('approved');
    expect(page.selected()?.status).toBe('pending');
    expect(page.actionError()).toContain('could not be updated');
    expect(page.saving()).toBe(false);
  });

  it('handles failed loads and paginates filtered results', () => {
    api.list.mockReturnValue(throwError(() => new Error('offline')));
    const page = create().componentInstance;
    expect(page.loaded()).toBe(false);
    expect(page.error()).toContain('could not be loaded');
    api.list.mockReturnValue(of(Array.from({ length: 11 }, (_, index) => ({ ...company, id: String(index) }))));
    page.load();
    expect(page.visible().length).toBe(10);
    page.page.set(2);
    expect(page.visible().length).toBe(1);
    page.filterStatus('suspended');
    expect(page.currentPage()).toBe(1);
  });

  it('allows only HTTP and HTTPS document links', () => {
    const page = create().componentInstance;
    expect(page.documentUrl({ url: 'https://example.com/document.pdf' })).toBe('https://example.com/document.pdf');
    expect(page.documentUrl('javascript:alert(1)')).toBeNull();
    expect(page.documentUrl({ url: 'data:text/html,test' })).toBeNull();
    expect(page.documents(null)).toEqual([]);
  });

  it('creates and edits a company while preserving unrelated location fields', () => {
    const page = create().componentInstance;
    page.startCreate();
    page.form.setValue({ name: 'New company', ownerId: '5', businessType: 'Catering', email: 'new@example.com',
      phone: '', description: 'Company description', city: 'Amman', address: 'Main street' });
    api.create.mockImplementation((body) => of({ ...body, id: '2' }));
    page.save();
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ status: 'pending', documents: [], gallery: [], ownerId: '5' }));
    expect(page.companies().length).toBe(2);
    const locationWithCoordinates = { city: 'Amman', lat: 31 };
    page.review({ ...company, location: locationWithCoordinates });
    page.edit();
    page.form.patchValue({ businessType: 'Equipment', email: 'office@example.com', city: 'Irbid' });
    api.update.mockImplementation((id, changes) => of({ ...company, ...changes, id }));
    page.save();
    expect(api.update).toHaveBeenCalledWith('1', expect.objectContaining({ location: { city: 'Irbid', lat: 31, address: '' } }));
  });

  it('rejects a company owner that is not a supplier', () => {
    const page = create().componentInstance;
    vi.mocked(TestBed.inject(UsersApiService).get).mockReturnValue(of({ id: '5', role: 'customer' } as AppUser));
    page.review(company); page.edit();
    page.form.patchValue({ businessType: 'Equipment' });
    page.save();
    expect(api.update).not.toHaveBeenCalled();
    expect(page.actionError()).toContain('existing equipment owner or service provider');
  });

  it('deletes only after confirmation and retains the company on failure', () => {
    const page = create().componentInstance;
    page.review(company); page.confirmDelete();
    expect(api.remove).not.toHaveBeenCalled();
    page.deleting.set(true);
    api.remove.mockReturnValue(throwError(() => new Error('offline')));
    page.confirmDelete();
    expect(page.companies().length).toBe(1);
    api.remove.mockReturnValue(of(company));
    page.confirmDelete();
    expect(page.companies()).toEqual([]);
    expect(page.selected()).toBeNull();
  });

  it('hides company creation and retains edit, view and delete actions', () => {
    const fixture = create();
    const page = fixture.componentInstance;
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    dialog.showModal = vi.fn(); dialog.close = vi.fn();
    const buttons = Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
    expect(buttons.some((button) => button.textContent?.trim() === 'Refresh')).toBe(false);
    expect(buttons.some((button) => button.textContent?.includes('Add company'))).toBe(false);
    expect(page.creating()).toBe(false);
    fixture.nativeElement.querySelector('[aria-label="Edit Occasion Supplies"]').click();
    fixture.detectChanges();
    expect(dialog.showModal).toHaveBeenCalled();
    expect(page.editing()).toBe(true);
    expect(page.form.controls.name.value).toBe(company.name);
    page.cancelEditor();
    fixture.nativeElement.querySelector('[aria-label="View Occasion Supplies"]').click();
    expect(page.editing()).toBe(false);
    expect(fixture.nativeElement.querySelector('[aria-label="Delete Occasion Supplies"]')).toBeNull();
    page.review(company, 'edit'); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.editor').textContent).toContain('Suspend company');
    expect(api.remove).not.toHaveBeenCalled();
  });
});

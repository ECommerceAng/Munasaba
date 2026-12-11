import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { SharedModule } from '@shared/shared-module';
import { of } from 'rxjs';
import { AdminUsersApiService } from '../data-access/admin-accounts.service';
import { ManageUsers } from './manage-users';
import { AppUser } from '@core/models/user.model';

describe('Manage service providers', () => {
  const provider = { id: '2', fullName: 'Provider', role: 'serviceProvider', status: 'pending', email: 'provider@example.com', phone: '' } as AppUser;
  let api: { list: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> };
  beforeEach(async () => {
    api = { list: vi.fn(() => of([provider, { ...provider, id: '3', role: 'customer' }])), update: vi.fn((id, changes) => of({ ...provider, ...changes })), create: vi.fn(), remove: vi.fn() };
    await TestBed.configureTestingModule({ declarations: [ManageUsers], imports: [SharedModule, FormsModule, ReactiveFormsModule], providers: [{ provide: AdminUsersApiService, useValue: api }, { provide: ActivatedRoute, useValue: { snapshot: { data: { accountRole: 'serviceProvider' } } } }] }).compileComponents();
  });
  function create() { const fixture = TestBed.createComponent(ManageUsers); fixture.detectChanges(); return fixture; }
  it('shows only service providers and does not allow account creation', () => {
    const fixture = create(); const page = fixture.componentInstance;
    expect(page.users()).toEqual([provider]); expect(fixture.nativeElement.querySelector('h1').textContent).toBe('Manage service providers');
    const labels = Array.from(fixture.nativeElement.querySelectorAll('button')).map(button => (button as HTMLButtonElement).textContent);
    expect(labels.some(text => text?.includes('Add customer'))).toBe(false);
    page.startCreate(); page.create(); expect(api.create).not.toHaveBeenCalled(); expect(page.creating()).toBe(false);
  });
  it('supports popup editing, approval and suspension', () => {
    const fixture = create(); const page = fixture.componentInstance;
    page.open(provider, 'edit'); fixture.detectChanges(); expect(fixture.nativeElement.querySelector('.detail-dialog')).not.toBeNull();
    page.form.patchValue({ fullName: 'Updated Provider' }); page.saveDetails();
    expect(api.update).toHaveBeenCalledWith('2', expect.objectContaining({ fullName: 'Updated Provider' }));
    page.setStatus('approved'); expect(page.selected()?.status).toBe('approved');
    page.setStatus('suspended'); expect(page.selected()?.status).toBe('suspended');
  });
});

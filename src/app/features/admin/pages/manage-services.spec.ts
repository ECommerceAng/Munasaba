import { TestBed } from '@angular/core/testing';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { SharedModule } from '@shared/shared-module';
import { of, Subject, throwError } from 'rxjs';
import { AdminServiceListing, AdminServicesService } from '../data-access/admin-services.service';
import { ManageServices } from './manage-services';

describe('ManageServices', () => {
  const venue: AdminServiceListing = { id: '1', companyId: '2', categoryId: '1', name: 'Amman Hall', description: 'Event venue',
    type: 'venue', price: 350, pricingType: 'fixed', status: 'active', capacity: 80, minimumGuests: null,
    location: { city: 'Amman', area: 'Abdoun', serviceArea: ['Amman'] }, amenities: [], packages: [],
    supportedEventTypes: [], serviceDetails: {}, bookingTerms: {}, venueDimensions: {}, equipmentIncluded: [], sustainabilityDetails: {},
  };
  let api: { list: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn>; removeIfUnused: ReturnType<typeof vi.fn> };
  beforeEach(async () => {
    api = { list: vi.fn(() => of([venue, { ...venue, id: '2', name: 'Event Planning', type: 'service' }])), update: vi.fn(), removeIfUnused: vi.fn() };
    await TestBed.configureTestingModule({ declarations: [ManageServices], imports: [SharedModule, FormsModule, ReactiveFormsModule],
      providers: [{ provide: AdminServicesService, useValue: api }],
    }).compileComponents();
  });
  function create() {
    const fixture = TestBed.createComponent(ManageServices);
    fixture.detectChanges(); return fixture;
  }

  it('searches and filters services and venues', () => {
    const page = create().componentInstance;
    page.filterType('venue'); expect(page.filtered().map((item) => item.id)).toEqual(['1']);
    page.search('AMMAN'); expect(page.filtered().length).toBe(1);
    page.filterStatus('inactive'); expect(page.filtered()).toEqual([]);
  });

  it('opens separate view, edit, and delete dialogs without deleting on click', () => {
    const fixture = create();
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    dialog.showModal = vi.fn(); dialog.close = vi.fn();
    fixture.nativeElement.querySelector('[aria-label="View Amman Hall"]').click(); fixture.detectChanges();
    expect(dialog.showModal).toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('dialog form')).toBeNull();
    fixture.nativeElement.querySelector('[aria-label="Edit Amman Hall"]').click(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('dialog form')).not.toBeNull();
    fixture.nativeElement.querySelector('[aria-label="Delete Amman Hall"]').click(); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Confirm delete');
    expect(api.removeIfUnused).not.toHaveBeenCalled();
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(fixture.componentInstance.selected()).toBeNull();
  });

  it('preserves booked listings and prevents duplicate deletion requests', () => {
    const page = create().componentInstance;
    const pending = new Subject<AdminServiceListing>();
    api.removeIfUnused.mockReturnValue(pending);
    page.open(venue, 'delete'); page.confirmDelete(); page.confirmDelete();
    expect(api.removeIfUnused).toHaveBeenCalledTimes(1);
    pending.error(new Error('This listing has customer bookings and cannot be deleted.'));
    expect(page.listings().length).toBe(2);
    expect(page.actionError()).toContain('cannot be deleted'); expect(page.saving()).toBe(false);
  });

  it('validates guest capacity and preserves operational fields and location metadata', () => {
    const page = create().componentInstance;
    page.open(venue, 'edit'); page.form.patchValue({ minimumGuests: 90 }); page.save();
    expect(api.update).not.toHaveBeenCalled();
    page.form.patchValue({ minimumGuests: 20, city: 'Irbid', status: 'inactive' });
    api.update.mockReturnValue(of({ ...venue, status: 'inactive' })); page.save();
    expect(api.update).toHaveBeenCalledWith('1', expect.objectContaining({ status: 'inactive',
      location: { city: 'Irbid', address: '', area: 'Abdoun', serviceArea: ['Amman'] },
    }));
    expect(api.update.mock.calls[0][1]).not.toHaveProperty('companyId');
    expect(api.update.mock.calls[0][1]).not.toHaveProperty('packages');
  });

  it('rejects invalid prices and catering actions', () => {
    const page = create().componentInstance;
    page.open({ ...venue, type: 'catering' }, 'edit'); expect(page.selected()).toBeNull();
    page.open(venue, 'edit'); page.form.patchValue({ price: -1 }); page.save();
    expect(api.update).not.toHaveBeenCalled();
  });

  it('shows load errors without reporting an empty successful result', () => {
    api.list.mockReturnValue(throwError(() => new Error('offline')));
    const page = create().componentInstance;
    expect(page.loaded()).toBe(false); expect(page.error()).toContain('could not be loaded');
  });
});

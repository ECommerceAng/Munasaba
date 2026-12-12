import { TestBed } from '@angular/core/testing';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { SharedModule } from '@shared/shared-module';
import { of, Subject, throwError } from 'rxjs';
import { AdminProduct, AdminProductsService } from '../data-access/admin-products.service';
import { ManageProducts } from './manage-products';

describe('ManageProducts', () => {
  const product = { id: '1', companyId: '1', name: 'Event Chair', description: 'A chair', offerType: 'both',
    salePrice: 25, dailyRentalPrice: 2, weeklyRentalPrice: 12, totalQuantity: 200, soldQuantity: 10, status: 'active' } as AdminProduct;
  let api: { list: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn>; removeIfUnused: ReturnType<typeof vi.fn> };
  beforeEach(async () => {
    api = { list: vi.fn(() => of([product, { ...product, id: '2', offerType: 'sale' }])), update: vi.fn(), removeIfUnused: vi.fn() };
    await TestBed.configureTestingModule({ declarations: [ManageProducts], imports: [SharedModule, FormsModule, ReactiveFormsModule],
      providers: [{ provide: AdminProductsService, useValue: api }],
    }).compileComponents();
  });
  function create() {
    const fixture = TestBed.createComponent(ManageProducts);
    fixture.detectChanges();
    return fixture;
  }

  it('filters sales and rentals, including dual-purpose products', () => {
    const page = create().componentInstance;
    page.filterOffer('rent');
    expect(page.filtered().map((item) => item.id)).toEqual(['1']);
    page.filterOffer('sale');
    expect(page.filtered().length).toBe(2);
    page.search('EVENT CHAIR'); expect(page.filtered().length).toBe(2);
    page.filterStatus('inactive'); expect(page.filtered()).toEqual([]);
  });

  it('offers separate view/edit/delete actions and requires confirmation before deletion', () => {
    const fixture = create();
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    dialog.showModal = vi.fn(); dialog.close = vi.fn();
    fixture.nativeElement.querySelector('[aria-label="View Event Chair"]').click();
    expect(dialog.showModal).toHaveBeenCalled();
    fixture.componentInstance.confirmDelete();
    expect(api.removeIfUnused).not.toHaveBeenCalled();
    fixture.nativeElement.querySelector('[aria-label="Delete Event Chair"]').click();
    expect(api.removeIfUnused).not.toHaveBeenCalled();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Confirm delete');
  });

  it('retains an ordered product after blocked deletion and prevents duplicate submissions', () => {
    const page = create().componentInstance;
    const request = new Subject<AdminProduct>();
    api.removeIfUnused.mockReturnValue(request);
    page.open(product, 'delete'); page.confirmDelete(); page.confirmDelete();
    expect(api.removeIfUnused).toHaveBeenCalledTimes(1);
    request.error(new Error('This product has orders and cannot be deleted.'));
    expect(page.products().length).toBe(2);
    expect(page.actionError()).toContain('cannot be deleted');
    expect(page.saving()).toBe(false);
  });

  it('validates quantities, preserves operational fields, and saves editable fields only', () => {
    const page = create().componentInstance;
    page.open(product, 'edit'); page.form.patchValue({ totalQuantity: 9 }); page.save();
    expect(api.update).not.toHaveBeenCalled();
    page.form.patchValue({ totalQuantity: 210, status: 'inactive' });
    api.update.mockReturnValue(of({ ...product, totalQuantity: 210, status: 'inactive' }));
    page.save();
    expect(api.update).toHaveBeenCalledWith('1', expect.objectContaining({ totalQuantity: 210, status: 'inactive' }));
    expect(api.update.mock.calls[0][1]).not.toHaveProperty('soldQuantity');
    expect(api.update.mock.calls[0][1]).not.toHaveProperty('companyId');
  });

  it('shows load failures instead of pretending the list is empty', () => {
    api.list.mockReturnValue(throwError(() => new Error('offline')));
    const page = create().componentInstance;
    expect(page.loaded()).toBe(false);
    expect(page.error()).toContain('could not be loaded');
  });

  it('uses real listing thumbnails and shows a neutral fallback for missing or broken images', () => {
    api.list.mockReturnValue(of([
      { ...product, imageUrl: '/images/chair-test.webp' },
      { ...product, id: '2', images: ['/images/table-test.webp'] },
      { ...product, id: '3' },
    ]));
    const fixture = create();
    const element = fixture.nativeElement as HTMLElement;
    const images = [...element.querySelectorAll<HTMLImageElement>('.admin-product-thumb img')];
    expect(images.map(img => img.getAttribute('src'))).toEqual(['/images/chair-test.webp', '/images/table-test.webp']);
    expect(element.querySelectorAll('.admin-product-thumb svg').length).toBe(3);
    images[0].dispatchEvent(new Event('error'));
    expect(images[0].style.display).toBe('none');
  });
});

import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { accountSession } from '../auth/account-access.testing';
import { CompaniesApiService } from './companies-api.service';
import { PackagesApiService } from './packages-api.service';
import { ProductService } from '../../features/marketplace/data-access/product.service';
import { SellerProductService } from '../../features/seller/data-access/seller-product.service';
import { MemberFiveApiService } from '../../features/services/data-access/member-five-api.service';
describe('Packages reuse actual owned offerings', () => {
  let session: ReturnType<typeof accountSession>;
  let api: PackagesApiService;
  let http: {
    listServices: ReturnType<typeof vi.fn>;
    listAvailability: ReturnType<typeof vi.fn>;
    createService: ReturnType<typeof vi.fn>;
    updateService: ReturnType<typeof vi.fn>;
  };
  const p = {
    id: 'p1',
    companyId: 'c1',
    status: 'active',
    categoryId: 'cat',
    name: 'Chair',
    salePrice: 20,
    quantity: 10,
    offerType: 'sale',
  };
  beforeEach(() => {
    session = accountSession('equipmentOwner');
    http = {
      listServices: vi.fn().mockReturnValue(of([])),
      listAvailability: vi.fn().mockReturnValue(of([])),
      createService: vi.fn().mockImplementation((body) => of({ ...body, id: 'new' })),
      updateService: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: session.auth },
        {
          provide: CompaniesApiService,
          useValue: {
            getByOwner: () =>
              of({ id: 'c1', ownerId: '1', status: 'approved', location: { city: 'Amman' } }),
            getApproved: () => of([{ id: 'c1', name: 'Approved' }]),
          },
        },
        { provide: MemberFiveApiService, useValue: http },
        { provide: ProductService, useValue: { getProducts: () => of([p]), getCategories: () => of([]) } },
        { provide: SellerProductService, useValue: { getProducts: () => of([p]) } },
      ],
    });
    api = TestBed.inject(PackagesApiService);
  });
  it('cannot publish fractional equipment quantities or another company’s product', async () => {
    await expect(
      api.saveEquipment('Chairs', 'Description', [{ productId: 'p1', quantity: 0.75, unitPrice: 20 }], '', [], 40, 'Wedding', 2),
    ).rejects.toThrow('whole quantities');
    await expect(
      api.saveEquipment('Chairs', 'Description', [{ productId: 'foreign', quantity: 1, unitPrice: 20 }], '', [], 40, 'Wedding', 2),
    ).rejects.toThrow('whole quantities');
    expect(http.createService).not.toHaveBeenCalled();
  });
  it('saves the agreed package price without inventing new stock', async () => {
    await api.saveEquipment('Chairs', 'Two chairs', [{ productId: 'p1', quantity: 2, unitPrice: 20 }], '', [], 40, 'Wedding', 2);
    expect(http.createService.mock.calls[0][0]).toMatchObject({
      companyId: 'c1',
      type: 'package',
      price: 40,
      status: 'draft',
      serviceDetails: { equipmentItems: [{ productId: 'p1', quantity: 2, unitPrice: 20 }], packageEventType: 'Wedding', packageGuests: 2 },
    });
    expect(http.createService.mock.calls[0][0]).not.toHaveProperty('quantity');
  });
  it('never shows packages from companies that are not approved', async () => {
    http.listServices.mockReturnValue(
      of([
        {
          id: 's1',
          companyId: 'foreign',
          type: 'service',
          status: 'active',
          packages: [{ id: 'opt', name: 'Package', price: 10 }],
        },
      ]),
    );
    expect(await api.list()).toEqual([]);
  });
  it('cannot remove another company’s service package', async () => {
    await expect(api.remove('foreign', 'option')).rejects.toThrow('does not belong');
    expect(http.updateService).not.toHaveBeenCalled();
  });
});

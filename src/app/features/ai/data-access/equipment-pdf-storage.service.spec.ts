import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { accountSession } from '@core/auth/account-access.testing';
import { SellerProductService } from '../../seller/data-access/seller-product.service';
import { EquipmentPdfStorageService } from './equipment-pdf-storage.service';
import { HttpClient } from '@angular/common/http';

describe('Equipment PDF file hosting', () => {
  let session: ReturnType<typeof accountSession>;
  let service: EquipmentPdfStorageService;
  let seller: { getProduct: ReturnType<typeof vi.fn> };
  let upload: ReturnType<typeof vi.spyOn>;
  const pdf = `data:application/pdf;base64,${btoa('%PDF-1.7\nreport')}`;
  beforeEach(() => {
    session = accountSession('equipmentOwner', '26');
    session.auth.getIdToken = vi.fn(async () => 'owner-id-token');
    seller = { getProduct: vi.fn(() => of({ id: '70', companyId: '5' })) };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: session.auth },
        { provide: SellerProductService, useValue: seller },
        {
          provide: HttpClient,
          useValue: {
            post: vi.fn(() =>
              of({
                url: 'https://res.cloudinary.com/demo/raw/upload/fl_attachment/v1/equipment.pdf',
              }),
            ),
          },
        },
      ],
    });
    service = TestBed.inject(EquipmentPdfStorageService);
    upload = vi
      .spyOn(service as any, 'upload')
      .mockResolvedValue('https://files.example.test/equipment.pdf');
  });
  it('checks ownership before uploading PDF bytes under the signed-in owner', async () => {
    expect(await service.publish('70', pdf)).toBe('https://files.example.test/equipment.pdf');
    expect(seller.getProduct).toHaveBeenCalledWith('70');
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload.mock.calls[0][0]).toBe('70');
    expect(upload.mock.calls[0][2]).toBe('owner-id-token');
    expect(Array.from(upload.mock.calls[0][1] as Uint8Array)).toEqual(
      Array.from(new TextEncoder().encode('%PDF-1.7\nreport')),
    );
  });
  it('rejects products the current account cannot access', async () => {
    seller.getProduct.mockReturnValue(throwError(() => new Error('Not your product')));
    await expect(service.publish('70', pdf)).rejects.toThrow('Not your product');
    expect(upload).not.toHaveBeenCalled();
  });
  it('rejects non-equipment accounts before uploading', async () => {
    session.user.update((user) => ({ ...user!, role: 'customer' }));
    await expect(service.publish('70', pdf)).rejects.toThrow();
    expect(upload).not.toHaveBeenCalled();
  });
  it.each(['data:text/html;base64,PGh0bWw+', `data:application/pdf;base64,${btoa('not a PDF')}`])(
    'rejects invalid PDF content',
    async (data) => {
      await expect(service.publish('70', data)).rejects.toThrow();
      expect(upload).not.toHaveBeenCalled();
    },
  );
  it('reports unavailable hosting without returning a fake file URL', async () => {
    upload.mockRejectedValue(new Error('storage/object-not-found'));
    await expect(service.publish('70', pdf)).rejects.toThrow(
      'Could not upload the equipment PDF to Cloudinary',
    );
  });
  it('sends PDF bytes and the current account token to the local server, never a Cloudinary secret', async () => {
    upload.mockRestore();
    await service.publish('70', pdf);
    const [url, body, options] = vi.mocked(TestBed.inject(HttpClient).post).mock.calls[0] as any[];
    expect(url).toBe('/equipment-pdf-api');
    expect(new TextDecoder().decode(body)).toBe('%PDF-1.7\nreport');
    expect(options.headers).toEqual({
      'Content-Type': 'application/pdf',
      Authorization: 'Bearer owner-id-token',
      'X-Equipment-Product': '70',
    });
  });
  it('discards a completed upload after the account changes', async () => {
    upload.mockImplementation(async () => {
      session.firebase.set(null);
      return 'https://files.example.test/equipment.pdf';
    });
    await expect(service.publish('70', pdf)).rejects.toThrow();
  });
});

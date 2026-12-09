import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { environment } from '../../../environments/environment';
import { CompaniesApiService } from './companies-api.service';

describe('CompaniesApiService', () => {
  let service: CompaniesApiService;
  let http: HttpTestingController;
  const url = `${environment.api.accounts}/companies`;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(CompaniesApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('filters owners exactly after the MockAPI substring query', async () => {
    const result = firstValueFrom(service.getByOwner('5'));
    http.expectOne(`${url}?ownerId=5`).flush([
      { id: '1', ownerId: '5', status: 'approved' },
      { id: '2', ownerId: '15', status: 'approved' },
    ]);
    await expect(result).resolves.toEqual([{ id: '1', ownerId: '5', status: 'approved' }]);
  });

  it('returns an empty list when there are no companies for an owner', async () => {
    const result = firstValueFrom(service.getByOwner('999'));
    http.expectOne(`${url}?ownerId=999`).flush('Not found', { status: 404, statusText: 'Not Found' });
    await expect(result).resolves.toEqual([]);
  });
});

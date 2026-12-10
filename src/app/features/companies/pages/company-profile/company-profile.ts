import { ProductService } from '../../../marketplace/data-access/product.service';
import { MemberFiveDataService } from '../../../services/data-access/member-five-data.service';
import { Offering } from '../../../services/data-access/offering.model';
import { from } from 'rxjs';
import { Component, inject, computed } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { CompaniesApiService } from '@core/api/companies-api.service';
import { AuthService } from '@core/auth/auth.service';
import { Company } from '@core/models/user.model';

@Component({
  selector: 'app-company-profile',
  standalone: false,
  templateUrl: './company-profile.html',
  styleUrl: '../companies.scss',
})
export class CompanyProfile {
  private readonly api = inject(CompaniesApiService);
  private readonly auth = inject(AuthService);
  private readonly productsApi = inject(ProductService);
  private readonly offeringsApi = inject(MemberFiveDataService);
  protected readonly catalog = toSignal(this.productsApi.getProducts().pipe(catchError(() => of([]))), {initialValue: []});
  protected readonly offerings = toSignal(from(this.offeringsApi.getOfferings()).pipe(catchError(() => of([]))), {initialValue: []});
  protected readonly products = computed(() => this.catalog().filter(p => p.companyId === this.state().company?.id));
  protected readonly services = computed(() => this.offerings().filter(s => s.companyId === this.state().company?.id));
  protected servicePath(item: Offering) { return item.kind === 'venue' ? '/venues' : item.kind === 'catering' ? '/catering' : '/services'; }

  protected readonly state = toSignal(
    inject(ActivatedRoute).paramMap.pipe(
      switchMap((params) =>
        this.api.getById(params.get('id')!).pipe(
          // Only approved companies are public (the owner can still preview their own)
          map((company) => ({
            loading: false,
            company:
              company && (company.status === 'approved' || company.ownerId === this.auth.profile()?.id)
                ? company
                : null,
          })),
          catchError(() => of({ loading: false, company: null as Company | null })),
          startWith({ loading: true, company: null as Company | null }),
        ),
      ),
    ),
    { initialValue: { loading: true, company: null } },
  );
}

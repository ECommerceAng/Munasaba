import { Component, inject } from '@angular/core';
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

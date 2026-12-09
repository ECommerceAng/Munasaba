import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of, startWith } from 'rxjs';
import { CompaniesApiService } from '@core/api/companies-api.service';
import { Company } from '@core/models/user.model';

type TypeFilter = 'all' | 'equipmentOwner' | 'serviceProvider';

@Component({
  selector: 'app-company-list',
  standalone: false,
  templateUrl: './company-list.html',
  styleUrl: '../companies.scss',
})
export class CompanyList {
  private readonly api = inject(CompaniesApiService);

  protected readonly filters: { value: TypeFilter; key: string }[] = [
    { value: 'all', key: 'companies.all' },
    { value: 'equipmentOwner', key: 'companies.equipmentOwner' },
    { value: 'serviceProvider', key: 'companies.serviceProvider' },
  ];
  protected readonly type = signal<TypeFilter>('all');
  protected readonly search = signal('');

  /** { loading, error, companies } */
  protected readonly state = toSignal(
    this.api.getApproved().pipe(
      map((companies) => ({ loading: false, error: false, companies })),
      catchError(() => of({ loading: false, error: true, companies: [] as Company[] })),
      startWith({ loading: true, error: false, companies: [] as Company[] }),
    ),
    { requireSync: true },
  );

  protected readonly visible = computed(() => {
    const text = this.search().trim().toLowerCase();
    return this.state().companies.filter(
      (c) =>
        (this.type() === 'all' || c.businessType === this.type()) &&
        (!text || `${c.name} ${c.description} ${c.location?.city ?? ''}`.toLowerCase().includes(text)),
    );
  });
}

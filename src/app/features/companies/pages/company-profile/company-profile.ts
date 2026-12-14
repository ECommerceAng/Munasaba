import { ProductService } from '../../../marketplace/data-access/product.service';
import { MemberFiveDataService } from '../../../services/data-access/member-five-data.service';
import { Offering } from '../../../services/data-access/offering.model';
import { from } from 'rxjs';
import { Component, HostListener, inject, computed, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { CompaniesApiService } from '@core/api/companies-api.service';
import { AuthService } from '@core/auth/auth.service';
import { Company } from '@core/models/user.model';
import { SAMPLE_COMPANY_GALLERY } from '@core/models/company-gallery';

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
  /** Instagram-style gallery: index of the photo open in the viewer, or null. */
  protected readonly viewerIndex = signal<number | null>(null);
  /** Photos that failed to load are hidden instead of showing a broken image. */
  protected readonly brokenPhotos = signal<ReadonlySet<string>>(new Set());
  protected readonly photos = computed(() => {
    const company = this.state().company;
    if (!company) return [];
    // Companies without their own photos show local sample scenery.
    const own = company.gallery?.filter(Boolean) ?? [];
    return (own.length ? own : SAMPLE_COMPANY_GALLERY).filter((url) => !this.brokenPhotos().has(url));
  });

  protected openPhoto(index: number): void {
    this.viewerIndex.set(index);
  }

  protected closePhoto(): void {
    this.viewerIndex.set(null);
  }

  protected stepPhoto(step: number): void {
    const count = this.photos().length;
    const index = this.viewerIndex();
    if (index === null || !count) return;
    this.viewerIndex.set((index + step + count) % count);
  }

  protected markBroken(url: string): void {
    this.brokenPhotos.update((set) => new Set(set).add(url));
    const index = this.viewerIndex();
    if (index !== null && index >= this.photos().length) this.viewerIndex.set(null);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(event: KeyboardEvent): void {
    if (this.viewerIndex() === null) return;
    // In RTL the "next" photo is on the left, so the arrow keys swap.
    const rtl = document.documentElement.dir === 'rtl';
    if (event.key === 'Escape') this.closePhoto();
    else if (event.key === 'ArrowRight') this.stepPhoto(rtl ? -1 : 1);
    else if (event.key === 'ArrowLeft') this.stepPhoto(rtl ? 1 : -1);
    else return;
    event.preventDefault();
  }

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

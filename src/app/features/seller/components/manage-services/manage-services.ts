import { SharedModule } from '@shared/shared-module';
import { Component, ElementRef, OnInit, ViewChild, inject, signal } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { CreateOfferingInput, Offering, OfferingKind } from '../../../services/data-access/offering.model';
import { MemberFiveDataService } from '../../../services/data-access/member-five-data.service';
import { TeamCategory } from '../../../services/data-access/team-api.model';
import { SharedModule } from '../../../../shared/shared-module';
import { ConfirmationService } from '@shared/components/confirmation-dialog/confirmation.service';

type ListingFilter = 'all' | 'service' | 'venue' | 'catering' | 'drafts';
type ListingStatus = 'active' | 'draft' | 'suspended';

interface ListingForm {
  kind: OfferingKind;
  categoryId: string;
  title: string;
  subtitle: string;
  description: string;
  city: string;
  area: string;
  priceFrom: number | null;
  priceUnit: Offering['priceUnit'];
  capacity: number | null;
  minimumGuests: number | null;
  imageUrls: string;
  packageName: string;
  packagePrice: number | null;
}

const EMPTY_FORM = (): ListingForm => ({
  kind: 'service', categoryId: '', title: '', subtitle: '', description: '', city: '', area: '',
  priceFrom: null, priceUnit: 'event', capacity: null, minimumGuests: null, imageUrls: '',
  packageName: '', packagePrice: null,
});

@Component({
  selector: 'app-manage-services',
  standalone: true,
  imports: [SharedModule],
  templateUrl: './manage-services.html',
  styleUrl: './manage-services.css',
})
export class ManageServices implements OnInit {
  readonly Math = Math;
  private readonly auth = inject(AuthService);
  @ViewChild('listingDialog') private listingDialog?: ElementRef<HTMLDialogElement>;
  private readonly data = inject(MemberFiveDataService);
  private readonly confirmation = inject(ConfirmationService);

  readonly tabs: { id: ListingFilter; label: string }[] = [
    { id: 'all', label: 'All Listings' },
    { id: 'service', label: 'Event Services' },
    { id: 'venue', label: 'Venues' },
    { id: 'catering', label: 'Catering' },
    { id: 'drafts', label: 'Drafts' },
  ];
  readonly typeLabels: Record<OfferingKind, string> = { service: 'Event Service', venue: 'Venue', catering: 'Catering' };

  readonly profileEmail = signal('');
  readonly companyId = signal('');
  readonly companyName = signal('Your provider company');
  readonly offerings = signal<Offering[]>([]);
  readonly categories = signal<TeamCategory[]>([]);
  selectedTab: ListingFilter = 'all';
  search = '';
  categoryFilter = '';
  categoryMenuOpen = false;
  page = 1;
  readonly pageSize = 6;
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly toast = signal('');
  pendingDelete: Offering | null = null;
  modalOpen = false;
  packageBuilderOpen = false;
  editingId = '';
  form = EMPTY_FORM();
  draftGuestCount = 100;
  private toastTimer?: ReturnType<typeof setTimeout>;

  async ngOnInit(): Promise<void> {
    await this.auth.ready;
    this.profileEmail.set(this.auth.profile()?.email ?? this.auth.firebaseUser()?.email ?? '');
    const uid = this.auth.firebaseUser()?.uid;
    if (!uid) {
      this.error.set('Sign in with your provider account to manage company listings.');
      this.loading.set(false);
      return;
    }
    try {
      const { serviceCompany } = await this.data.getSignedInUser(uid);
      if (!serviceCompany) {
        this.error.set('This account is not connected to an approved service-provider company.');
        return;
      }
      this.companyId.set(serviceCompany.id);
      this.companyName.set(serviceCompany.name);
      const [listings, categories] = await Promise.all([
        this.data.getManageableOfferings(serviceCompany.id),
        this.data.getActiveCategories(),
      ]);
      this.offerings.set(listings);
      this.categories.set(categories.filter((category) => category.type === 'service' || category.type === 'venue' || category.type === 'catering'));
    } catch (error) {
      this.error.set(error instanceof Error ? error.message : 'Could not load your listings from the Services API.');
    } finally {
      this.loading.set(false);
    }
  }

  get activeCount(): number { return this.offerings().filter((item) => this.statusOf(item) === 'active').length; }
  get draftCount(): number { return this.offerings().filter((item) => this.statusOf(item) === 'draft').length; }
  get activeListings(): Offering[] { return this.offerings().filter((item) => this.statusOf(item) === 'active').sort((a, b) => this.createdAtOf(b) - this.createdAtOf(a)); }
  get filteredListings(): Offering[] {
    const term = this.search.trim().toLowerCase();
    return this.offerings().filter((item) => {
      const matchesTab = this.selectedTab === 'all'
        || (this.selectedTab === 'drafts' ? this.statusOf(item) === 'draft' : item.kind === this.selectedTab);
      const matchesCategory = !this.categoryFilter || item.category === this.categoryFilter;
      const matchesSearch = !term || `${item.title} ${item.category} ${item.city} ${item.area}`.toLowerCase().includes(term);
      return matchesTab && matchesCategory && matchesSearch;
    }).sort((a, b) => this.createdAtOf(b) - this.createdAtOf(a));
  }
  get pageCount(): number { return Math.max(1, Math.ceil(this.filteredListings.length / this.pageSize)); }
  get pageItems(): Offering[] { return this.filteredListings.slice((this.page - 1) * this.pageSize, this.page * this.pageSize); }
  get listingCategories(): string[] { return [...new Set(this.offerings().map((item) => item.category).filter(Boolean))].sort(); }
  get categoriesForKind(): TeamCategory[] { return this.categories().filter((category) => category.type === this.form.kind); }
  get suggestedItems(): Offering[] { return this.activeListings.slice(0, 3); }
  get suggestedEstimate(): number {
    return this.suggestedItems.reduce((sum, item) => sum + (item.priceUnit === 'person' ? item.priceFrom * this.draftGuestCount : item.priceFrom), 0);
  }

  private createdAtOf(item: Offering): number {
    const value = Date.parse(item.apiRecord?.createdAt ?? '');
    return Number.isFinite(value) ? value : 0;
  }

  countFor(tab: ListingFilter): number {
    if (tab === 'all') return this.offerings().length;
    if (tab === 'drafts') return this.draftCount;
    return this.offerings().filter((item) => item.kind === tab).length;
  }
  statusOf(item: Offering): ListingStatus { return item.apiRecord?.status ?? (item.active ? 'active' : 'draft'); }
  statusLabel(item: Offering): string { return this.statusOf(item) === 'active' ? 'Active' : this.statusOf(item) === 'draft' ? 'Draft' : 'Paused'; }
  imageOf(item: Offering): string { return item.images[0] || 'https://cdn.pixabay.com/photo/2016/03/08/10/30/wedding-1243717_1280.jpg'; }
  priceLabel(item: Offering): string {
    if (item.kind === 'catering') return `${item.priceFrom.toLocaleString()} JOD / guest${item.minimumGuests ? ` · Min. ${item.minimumGuests}` : ''}`;
    if (item.kind === 'venue') return `${item.priceFrom.toLocaleString()} JOD / day${item.capacity ? ` · ${item.capacity} guests` : ''}`;
    const pack = item.packages[0];
    return pack ? `${pack.name}: ${pack.price.toLocaleString()} JOD / ${this.priceUnit(pack.priceUnit)}` : `${item.priceFrom.toLocaleString()} JOD / ${this.priceUnit(item.priceUnit)}`;
  }
  priceUnit(unit: Offering['priceUnit']): string { return { event: 'event', person: 'guest', hour: 'hour', day: 'day' }[unit]; }
  setTab(tab: ListingFilter): void { this.selectedTab = tab; this.page = 1; }
  changeFilter(): void { this.page = 1; }
  setCategoryFilter(category: string): void { this.categoryFilter = category; this.changeFilter(); this.categoryMenuOpen = false; }
  changeKind(kind: OfferingKind): void { this.form.kind = kind; this.form.categoryId = ''; }
  goToPage(page: number): void { this.page = Math.min(this.pageCount, Math.max(1, page)); }
  trackById(_index: number, item: Offering): string { return item.id; }

  openCreate(): void { this.toast.set(''); this.editingId = ''; this.form = EMPTY_FORM(); this.modalOpen = true; this.listingDialog?.nativeElement.showModal(); }
  openEdit(item: Offering): void {
    this.toast.set('');
    this.editingId = item.id;
    this.form = {
      kind: item.kind, categoryId: item.categoryId, title: item.title, subtitle: item.subtitle, description: item.description,
      city: item.city, area: item.area, priceFrom: item.priceFrom, priceUnit: item.priceUnit,
      capacity: item.capacity ?? null, minimumGuests: item.minimumGuests ?? null, imageUrls: item.images.join('\n'),
      packageName: item.packages[0]?.name ?? '', packagePrice: item.packages[0]?.price ?? null,
    };
    this.modalOpen = true;
    this.listingDialog?.nativeElement.showModal();
  }

  closeListing(): void { this.modalOpen = false; this.listingDialog?.nativeElement.close(); }

  async save(status: 'active' | 'draft'): Promise<void> {
    if (this.saving()) return;
    if (!this.form.title.trim() || !this.form.categoryId || !this.form.description.trim() || !this.form.city.trim() || !this.form.priceFrom || this.form.priceFrom < 1) {
      this.notify('Complete the required listing fields before saving.');
      return;
    }
    const previous = this.offerings().find((item) => item.id === this.editingId);
    const category = this.categories().find((item) => item.id === this.form.categoryId);
    if (!category) { this.notify('Choose a valid active category.'); return; }
    const packageName = this.form.packageName.trim();
    const packages = packageName ? [{
      id: previous?.packages[0]?.id ?? crypto.randomUUID(), name: packageName, description: packageName,
      price: Number(this.form.packagePrice || this.form.priceFrom), priceUnit: this.form.priceUnit,
      includes: previous?.packages[0]?.includes ?? [],
    }, ...(previous?.packages.slice(1) ?? [])] : (previous?.packages ?? []);
    const input: CreateOfferingInput = {
      ...(previous ?? {} as Offering), id: previous?.id, kind: this.form.kind, title: this.form.title.trim(),
      subtitle: this.form.subtitle.trim() || this.form.title.trim(), description: this.form.description.trim(),
      category: category.name, categoryId: category.id, companyId: this.companyId(), companyName: this.companyName(),
      city: this.form.city.trim(), governorate: previous?.governorate || this.form.city.trim(), area: this.form.area.trim(),
      priceFrom: Number(this.form.priceFrom), priceUnit: this.form.priceUnit,
      capacity: this.form.kind === 'venue' ? this.form.capacity || undefined : undefined,
      minimumGuests: this.form.kind === 'catering' ? this.form.minimumGuests || undefined : undefined,
      duration: previous?.duration, amenities: previous?.amenities ?? [],
      images: this.form.imageUrls.split(/\r?\n/).map((url) => url.trim()).filter(Boolean), packages,
      menuItems: previous?.menuItems ?? [], supportedEventTypes: previous?.supportedEventTypes ?? [],
      featured: previous?.featured ?? false, active: status === 'active', apiRecord: previous?.apiRecord,
    };
    this.saving.set(true);
    try {
      await this.data.saveOffering(input);
      this.closeListing();
      await this.reload();
      this.notify(status === 'active' ? 'Listing published.' : 'Draft saved.');
    } catch (error) {
      this.notify(error instanceof Error ? error.message : 'Could not save the listing.');
    } finally { this.saving.set(false); }
  }

  async publish(item: Offering): Promise<void> {
    try {
      await this.data.saveOffering({ ...item, active: true, apiRecord: item.apiRecord });
      await this.reload();
      this.notify('Listing published and available to customers.');
    } catch (error) { this.notify(error instanceof Error ? error.message : 'Could not publish the listing.'); }
  }
  async delete(item: Offering | null): Promise<void> {
    if (!item) return;
    try { await this.data.removeOffering(item.id); await this.reload(); this.notify('Listing deleted.'); }
    catch (error) { this.notify(error instanceof Error ? error.message : 'Could not delete the listing.'); }
  }
  showAvailability(): void { this.availabilityInfoOpen = true; }
  closeAvailabilityInfo(): void { this.availabilityInfoOpen = false; }
  @HostListener('document:click', ['$event']) closeCategoryMenuOnOutsideClick(event: MouseEvent): void {
    const target = event.target;
    if (target instanceof Element && !target.closest('.category-select')) this.categoryMenuOpen = false;
  }
  @HostListener('document:keydown.escape') closeOverlaysOnEscape(): void { this.categoryMenuOpen = false; this.closeAvailabilityInfo(); }
  async reload(): Promise<void> {
    this.loading.set(true);
    try { this.offerings.set(await this.data.getManageableOfferings(this.companyId())); this.error.set(''); }
    catch (error) { this.error.set(error instanceof Error ? error.message : 'Could not refresh your listings.'); }
    finally { this.loading.set(false); }
  }
  notify(message: string): void {
    this.toast.set(message);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(''), 3800);
  }
  ngOnDestroy(): void { if (this.toastTimer) clearTimeout(this.toastTimer); }
}

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ChangeDetectorRef, Component, inject, OnDestroy, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { combineLatest, Subscription } from 'rxjs';
import { Booking, BookingStatus, CreateBookingInput } from '../../../features/services/data-access/booking.model';
import { MemberFiveDataService } from '../../../features/services/data-access/member-five-data.service';
import { CreateOfferingInput, Offering, OfferingKind } from '../../../features/services/data-access/offering.model';
import { AuthService } from '../../../core/auth/auth.service';
import { TeamCategory, TeamEvent } from '../../../features/services/data-access/team-api.model';

type WorkspaceView = 'listing' | 'details' | 'booking' | 'my-bookings' | 'manage' | 'manage-bookings';
type HeroPhoto = { src: string; alt: string };

const HERO_PHOTOS: Record<OfferingKind, readonly HeroPhoto[]> = {
  service: [
    { src: 'https://cdn.pixabay.com/photo/2016/03/08/10/30/wedding-1243717_1280.jpg', alt: 'Warm indoor reception hall arranged for a celebration' },
    { src: 'https://cdn.pixabay.com/photo/2020/09/18/21/13/wedding-photography-5582980_1280.jpg', alt: 'White floral centerpiece and candlelight on an event table' },
    { src: 'https://cdn.pixabay.com/photo/2013/09/05/10/38/catering-179046_1280.jpg', alt: 'Carefully arranged buffet dishes for a celebration' },
    { src: 'https://cdn.pixabay.com/photo/2014/08/07/13/28/marquee-412381_1280.jpg', alt: 'An event stage set with lighting and sound equipment' },
    { src: 'https://cdn.pixabay.com/photo/2016/03/27/20/54/wedding-reception-1284245_1280.jpg', alt: 'A bright reception table with flowers and glassware' },
    { src: 'https://cdn.pixabay.com/photo/2016/02/01/18/27/wedding-table-1174141_1280.jpg', alt: 'A candlelit table setting in a banquet room' },
  ],
  venue: [
    { src: 'https://cdn.pixabay.com/photo/2016/03/08/10/30/wedding-1243717_1280.jpg', alt: 'Warm indoor reception hall arranged for a celebration' },
    { src: 'https://cdn.pixabay.com/photo/2020/09/18/21/13/wedding-photography-5582980_1280.jpg', alt: 'White floral centerpiece and candlelight on an event table' },
    { src: 'https://cdn.pixabay.com/photo/2016/03/27/20/54/wedding-reception-1284245_1280.jpg', alt: 'A bright reception table with flowers and glassware' },
    { src: 'https://cdn.pixabay.com/photo/2016/02/01/18/27/wedding-table-1174141_1280.jpg', alt: 'A candlelit table setting in a banquet room' },
    { src: 'https://cdn.pixabay.com/photo/2014/08/07/13/28/marquee-412381_1280.jpg', alt: 'An event stage set with lighting and sound equipment' },
  ],
  catering: [
    { src: 'https://cdn.pixabay.com/photo/2013/09/05/10/38/catering-179046_1280.jpg', alt: 'Fresh buffet dishes prepared for a celebration' },
    { src: 'https://cdn.pixabay.com/photo/2020/09/18/21/13/wedding-photography-5582980_1280.jpg', alt: 'White floral centerpiece and candlelight on an event table' },
    { src: 'https://cdn.pixabay.com/photo/2016/03/27/20/54/wedding-reception-1284245_1280.jpg', alt: 'A bright reception table with flowers and glassware' },
    { src: 'https://cdn.pixabay.com/photo/2016/02/01/18/27/wedding-table-1174141_1280.jpg', alt: 'A candlelit table setting in a banquet room' },
    { src: 'https://cdn.pixabay.com/photo/2016/03/08/10/30/wedding-1243717_1280.jpg', alt: 'A banquet hall prepared for an event' },
  ],
};

@Component({
  selector: 'app-offering-workspace-page',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterLink],
  templateUrl: './offering-workspace-page.html',
})
export class OfferingWorkspacePage implements OnInit, OnDestroy {
  kind: OfferingKind = 'service';
  view: WorkspaceView = 'listing';
  offering?: Offering;
  offerings: Offering[] = [];
  bookings: Booking[] = [];
  search = '';
  selectedArea = '';
  categoryFilter = '';
  activeFilter = 'All';
  toast = '';
  loading = false;
  loadError = '';
  requestedOfferingId = '';
  apiNotice = '';
  isOfferingFormOpen = false;
  editingOfferingId?: string;
  packageSuggestion?: { title: string; items: Offering[]; estimatedTotal: number };
  packageGuests = 100;
  bookingSuccess?: Booking;
  activeCategories: TeamCategory[] = [];
  userEvents: TeamEvent[] = [];
  profileCompanyName = '';

  /** Resolved from the shared users API using the signed-in Firebase UID. */
  profileUserId: string | null = null;
  /** Resolved from the shared companies API using users.id. */
  profileCompanyId: string | null = null;

  readonly filters = ['All', 'Top rated', 'Lowest price'];
  readonly areas = ['All governorates', 'Ajloun', 'Amman', 'Aqaba', 'Balqa', 'Irbid', 'Jerash', 'Karak', "Ma'an", 'Madaba', 'Mafraq', 'Tafileh', 'Zarqa'];
  readonly today = new Date().toISOString().slice(0, 10);
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly cdr = inject(ChangeDetectorRef);
  private routeSubscription?: Subscription;
  private currentRouteKey = '';
  private profileContextResolved = false;
  private toastTimer?: ReturnType<typeof setTimeout>;
  private heroTimer?: ReturnType<typeof setInterval>;
  heroSlideIndex = 0;

  readonly bookingForm = this.fb.group({
    eventDate: ['', Validators.required], startTime: ['', Validators.required], endTime: ['', Validators.required],
    eventType: ['', [Validators.required, Validators.minLength(3)]],
    guestsCount: [50, [Validators.required, Validators.min(1)]], location: ['', [Validators.required, Validators.minLength(2)]],
    packageId: [''], eventId: [''], specialRequirements: [''],
  });

  readonly offeringForm = this.fb.group({
    kind: ['service' as OfferingKind, Validators.required], title: ['', [Validators.required, Validators.minLength(4)]],
    subtitle: ['', Validators.required], description: ['', [Validators.required, Validators.minLength(20)]],
    categoryId: ['', Validators.required],
    city: ['', Validators.required], area: ['', Validators.required], imageUrls: [''],
    priceFrom: [0, [Validators.required, Validators.min(1)]],
    priceUnit: ['event' as 'event' | 'person' | 'hour' | 'day', Validators.required], capacity: [null as number | null],
    minimumGuests: [null as number | null], packageName: [''], packageDescription: [''],
    packagePrice: [null as number | null], packagePriceUnit: ['event' as 'event' | 'person' | 'hour' | 'day'], packageIncludes: [''],
  });

  constructor(private readonly route: ActivatedRoute, private readonly router: Router, readonly data: MemberFiveDataService) {}

  ngOnInit(): void {
    this.routeSubscription = combineLatest([this.route.data, this.route.paramMap]).subscribe(([data, params]) => {
      this.kind = (data['kind'] as OfferingKind | undefined) ?? 'service';
      this.view = (data['view'] as WorkspaceView | undefined) ?? 'listing';
      this.offerings = [];
      this.bookings = [];
      this.heroSlideIndex = 0;
      this.startHeroAutoSlide();
      this.bookingSuccess = undefined;
      this.requestedOfferingId = params.get('id') ?? '';
      this.currentRouteKey = `${this.kind}/${this.view}/${this.requestedOfferingId}`;
      const navigationState = this.router.getCurrentNavigation()?.extras.state as { selectedOffering?: Offering } | undefined;
      const historyState = typeof window !== 'undefined' ? window.history.state as { selectedOffering?: Offering } : undefined;
      const selectedOffering = navigationState?.selectedOffering ?? historyState?.selectedOffering;
      this.offering = selectedOffering && selectedOffering.kind === this.kind
        && String(selectedOffering.id) === this.requestedOfferingId
        && (this.view === 'details' || this.view === 'booking')
        ? selectedOffering : undefined;
      this.loadError = '';
      // Hide the not-found state immediately while route data is being requested.
      this.loading = !this.offering;
      this.cdr.markForCheck();
      if (this.needsProfileContext && !this.profileContextResolved) {
        void this.loadCategories(this.kind);
      } else {
        void this.loadCategoriesAndRefresh(this.requestedOfferingId);
      }
    });
    void this.loadSignedInContext();
  }

  ngOnDestroy(): void {
    this.routeSubscription?.unsubscribe();
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.pauseHeroAutoSlide();
  }

  get pageTitle(): string {
    const titles: Record<OfferingKind, string> = { service: 'Services', venue: 'Venues', catering: 'Catering' };
    return this.view === 'manage' ? 'Manage Services' : this.view === 'manage-bookings' ? 'Manage Bookings' : this.view === 'my-bookings' ? 'My Bookings' : titles[this.kind];
  }

  get collectionLabel(): string { return this.kind === 'venue' ? 'Venues' : this.kind === 'catering' ? 'Catering' : 'Services'; }
  get detailsPageName(): string { return this.kind === 'venue' ? 'Venue Details' : this.kind === 'catering' ? 'Catering Details' : 'Service Details'; }
  get bookingPageName(): string { return this.kind === 'venue' ? 'Venue Booking' : this.kind === 'catering' ? 'Catering Booking' : 'Service Booking'; }
  private get needsProfileContext(): boolean { return this.view === 'my-bookings' || this.view === 'manage' || this.view === 'manage-bookings'; }
  get providerAccessRequired(): boolean { return (this.view === 'manage' || this.view === 'manage-bookings') && this.profileContextResolved && !this.profileCompanyId; }
  get providerAccessTitle(): string { return this.view === 'manage-bookings' ? 'Review booking requests from a provider account' : 'Manage your services from a provider account'; }

  get filteredOfferings(): Offering[] {
    let items = [...this.offerings];
    const term = this.search.trim().toLowerCase();
    if (term) items = items.filter((item) => `${item.title} ${item.companyName} ${item.category} ${item.area} ${item.city} ${item.governorate}`.toLowerCase().includes(term));
    if (this.selectedArea) items = items.filter((item) => item.governorate === this.selectedArea);
    if (this.categoryFilter) items = items.filter((item) => item.category === this.categoryFilter);
    if (this.activeFilter === 'Top rated') items = [...items].sort((a, b) => b.rating - a.rating);
    else if (this.activeFilter === 'Lowest price') items = [...items].sort((a, b) => a.priceFrom - b.priceFrom);
    else items = [...items].sort((a, b) => Number(b.featured) - Number(a.featured));
    return items;
  }

  get currencyLabel(): string { return 'JOD'; }
  get categories(): TeamCategory[] { return this.activeCategories; }
  get listingCategories(): string[] { return [...new Set(this.offerings.map((item) => item.category).filter(Boolean))].sort(); }
  get hasActiveFilters(): boolean { return Boolean(this.search || this.selectedArea || this.categoryFilter || this.activeFilter !== 'All'); }
  get heroGalleryImages(): readonly HeroPhoto[] { return HERO_PHOTOS[this.kind]; }
  get activeHeroPhoto(): HeroPhoto { return this.heroGalleryImages[this.heroSlideIndex]; }
  get heroPhotoTitle(): string {
    const captions: Record<OfferingKind, string[]> = {
      venue: ['A beautiful space for your celebration', 'Thoughtful details for your special day', 'A table set for gathering', 'Room for every kind of event', 'A warm welcome for your guests'],
      service: ['The finishing touches make the day', 'Thoughtful details, beautifully arranged', 'A team to bring your plans together', 'Make your celebration memorable', 'Find the right people for your event'],
      catering: ['A menu made for sharing', 'Fresh details for the celebration', 'A table everyone can gather around', 'Made to bring people together', 'A little something for every guest'],
    };
    return captions[this.kind][this.heroSlideIndex] ?? captions[this.kind][0];
  }

  changeHeroSlide(direction: -1 | 1): void {
    const length = this.heroGalleryImages.length;
    this.heroSlideIndex = (this.heroSlideIndex + direction + length) % length;
    this.startHeroAutoSlide();
  }

  showHeroSlide(index: number): void {
    this.heroSlideIndex = index;
    this.startHeroAutoSlide();
  }

  startHeroAutoSlide(): void {
    this.pauseHeroAutoSlide();
    if (this.view !== 'listing' || (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    this.heroTimer = setInterval(() => {
      this.heroSlideIndex = (this.heroSlideIndex + 1) % this.heroGalleryImages.length;
    }, 4000);
  }

  pauseHeroAutoSlide(): void {
    if (this.heroTimer) clearInterval(this.heroTimer);
    this.heroTimer = undefined;
  }

  async refresh(routeId?: string | null): Promise<void> {
    const requestKey = `${this.kind}/${this.view}/${routeId ?? this.route.snapshot.paramMap.get('id') ?? ''}`;
    this.loading = true;
    this.cdr.markForCheck();
    this.loadError = '';
    this.apiNotice = '';
    try {
      if (this.view === 'details' || this.view === 'booking') {
        const id = routeId ?? this.route.snapshot.paramMap.get('id');
        if (!id) throw new Error('The service ID is missing from this route.');
        this.requestedOfferingId = id;
        if (this.offering && String(this.offering.id) === String(id) && this.offering.kind === this.kind) return;
        let detail: Offering | undefined;
        try { detail = await this.data.getOffering(id); }
        catch { /* Use the filtered collection as a fallback if the ID route fails. */ }
        if (requestKey !== this.currentRouteKey) return;
        if (!detail?.id) {
          const records = await this.data.getMarketplaceOfferings(this.kind);
          if (requestKey !== this.currentRouteKey) return;
          detail = records.offerings.find((item) => String(item.id) === String(id));
        }
        if (!detail) throw new Error(`The Services API did not return this ${this.kindLabel(this.kind).toLowerCase()} (ID ${id}). Check the connection and try again.`);
        if (detail.kind !== this.kind) throw new Error(`This record is a ${this.kindLabel(detail.kind).toLowerCase()}, not a ${this.kindLabel(this.kind).toLowerCase()}.`);
        this.offering = this.withCategoryLabel(detail);
        this.cdr.markForCheck();
      } else if (this.view === 'manage') {
        if (!this.profileCompanyId) throw new Error('This page is for service providers. Sign in with a service-provider account linked to an approved company in the shared Accounts API.');
        this.offerings = (await this.data.getManageableOfferings(this.profileCompanyId)).map((item) => this.withCategoryLabel(item));
      } else if (this.view === 'my-bookings') {
        if (!this.profileUserId) throw new Error('Your users.id from the shared account API is required to load bookings.');
        this.bookings = await this.data.getMyBookings(this.profileUserId);
      } else if (this.view === 'manage-bookings') {
        if (!this.profileCompanyId) throw new Error('This page is for service providers. Sign in with a service-provider account linked to an approved company in the shared Accounts API.');
        this.bookings = await this.data.getSellerBookings(this.profileCompanyId);
      } else {
        const result = await this.data.getMarketplaceOfferings(this.kind);
        if (requestKey !== this.currentRouteKey) return;
        this.offerings = result.offerings
          .filter((item) => item.kind === this.kind)
          .map((item) => this.withCategoryLabel(item));
        this.cdr.markForCheck();
        if (this.offerings.length === 0 && result.invalidRecords > 0) {
          this.apiNotice = `The API is responding, but ${result.invalidRecords} service records have incomplete or invalid fields. Correct those records in MockAPI, then reload the page.`;
        }
      }
    } catch (error) {
      if (requestKey !== this.currentRouteKey) return;
      this.loadError = error instanceof Error ? error.message : 'Could not load data from the API.';
      if (!this.providerAccessRequired) this.showToast(this.loadError);
    } finally {
      // Every route attempt must leave the loading state, including a request that
      // completed after Angular already emitted a newer data/paramMap snapshot.
      this.loading = false;
      this.cdr.markForCheck();
    }
  }

  private async loadCategoriesAndRefresh(routeId?: string | null): Promise<void> {
    const categoriesRequest = this.loadCategories(this.kind);

    // Details and booking depend on the Services API only. Load them without waiting for
    // the shared categories API, which may be slow or unavailable.
    await this.refresh(routeId);
    await categoriesRequest;
  }

  private async loadCategories(kind: OfferingKind): Promise<void> {
    try {
      const categories = await this.data.getActiveCategories(kind);
      if (this.kind === kind) this.activeCategories = categories;
    } catch (error) {
      if (this.kind === kind) this.activeCategories = [];
      this.showToast(error instanceof Error ? error.message : 'Could not load categories.');
    } finally {
      this.cdr.markForCheck();
    }
  }

  private async loadSignedInContext(): Promise<void> {
    try {
      await this.auth.ready;
      const firebaseUid = this.auth.firebaseUser()?.uid;
      if (firebaseUid) {
        const context = await this.data.getSignedInUser(firebaseUid);
        this.profileUserId = context.user.id;
        this.profileCompanyId = context.serviceCompany?.id ?? null;
        this.profileCompanyName = context.serviceCompany?.name ?? '';
        this.cdr.markForCheck();
        try { this.userEvents = await this.data.getUserEvents(context.user.id); }
        catch { this.userEvents = []; }
      }
    } catch (error) {
      this.showToast(error instanceof Error ? error.message : 'Could not load your shared account profile.');
    } finally {
      this.profileContextResolved = true;
      if (this.needsProfileContext) await this.refresh();
    }
  }

  private withCategoryLabel(item: Offering): Offering {
    const category = this.activeCategories.find((candidate) => candidate.id === item.categoryId);
    return category && item.category === item.categoryId ? { ...item, category: category.name } : item;
  }

  openDetails(item: Offering): void { void this.router.navigate([this.basePath, item.id], { state: { selectedOffering: item } }); }
  openBooking(item: Offering): void { void this.router.navigate([this.basePath, item.id, 'book'], { state: { selectedOffering: item } }); }
  get basePath(): string { return this.kind === 'venue' ? '/venues' : this.kind === 'catering' ? '/catering' : '/services'; }

  async submitBooking(): Promise<void> {
    this.bookingForm.markAllAsTouched();
    if (this.bookingForm.invalid || !this.offering) return;
    if (!this.profileUserId) { this.showToast('Booking requires your users.id from the shared account API.'); return; }
    const value = this.bookingForm.getRawValue();
    if (value.eventDate && value.eventDate < this.today) { this.bookingForm.controls.eventDate.setErrors({ pastDate: true }); return; }
    if (!Number.isInteger(Number(value.guestsCount))) { this.bookingForm.controls.guestsCount.setErrors({ integer: true }); return; }
    if (value.startTime && value.endTime && value.endTime <= value.startTime) { this.bookingForm.controls.endTime.setErrors({ beforeStart: true }); return; }
    if (this.offering.capacity && Number(value.guestsCount) > this.offering.capacity) { this.bookingForm.controls.guestsCount.setErrors({ capacity: true }); return; }
    const payload: CreateBookingInput = {
      offeringId: this.offering.id, eventDate: value.eventDate!, startTime: value.startTime!, endTime: value.endTime!,
      eventType: value.eventType!, guestsCount: Number(value.guestsCount),
      location: { city: this.offering.city, area: value.location! }, packageId: value.packageId || undefined,
      eventId: value.eventId || null,
      specialRequirements: value.specialRequirements ?? '',
    };
    try {
      this.bookingSuccess = await this.data.createBooking(payload, this.profileUserId);
      await this.refresh();
      this.view = 'booking';
      this.bookingForm.reset({ guestsCount: 50 });
      this.showToast('Your booking request was saved.');
    } catch (error) { this.showToast(error instanceof Error ? error.message : 'Could not send the booking request.'); }
  }

  startCreateOffering(): void {
    this.editingOfferingId = undefined;
    this.offeringForm.reset({ kind: 'service', priceUnit: 'event', priceFrom: 0, packagePriceUnit: 'event' });
    this.isOfferingFormOpen = true;
  }

  startEditOffering(item: Offering): void {
    this.editingOfferingId = item.id;
    const primaryPackage = item.packages[0];
    this.offeringForm.patchValue({ kind: item.kind, title: item.title, subtitle: item.subtitle, description: item.description, categoryId: item.categoryId, city: item.city, area: item.area, imageUrls: item.images.join('\n'), priceFrom: item.priceFrom, priceUnit: item.priceUnit, capacity: item.capacity ?? null, minimumGuests: item.minimumGuests ?? null, packageName: primaryPackage?.name ?? '', packageDescription: primaryPackage?.description ?? '', packagePrice: primaryPackage?.price ?? null, packagePriceUnit: primaryPackage?.priceUnit ?? 'event', packageIncludes: primaryPackage?.includes.join(', ') ?? '' });
    this.isOfferingFormOpen = true;
  }

  async saveOffering(): Promise<void> {
    this.offeringForm.markAllAsTouched();
    if (this.offeringForm.invalid) return;
    const value = this.offeringForm.getRawValue();
    const previous = this.editingOfferingId ? this.offerings.find((item) => item.id === this.editingOfferingId) : undefined;
    if (!this.profileCompanyId) { this.showToast('Your approved service-provider company is required before publishing an offer.'); return; }
    const selectedCategory = this.activeCategories.find((category) => category.id === value.categoryId);
    if (!selectedCategory) { this.showToast('Choose an active category from the team categories API.'); return; }
    const packageName = value.packageName?.trim();
    const packages = packageName ? [{ id: previous?.packages[0]?.id ?? crypto.randomUUID(), name: packageName, description: value.packageDescription?.trim() || packageName, price: Number(value.packagePrice || value.priceFrom), priceUnit: value.packagePriceUnit ?? value.priceUnit!, minimumGuests: value.minimumGuests ? Number(value.minimumGuests) : undefined, includes: (value.packageIncludes ?? '').split(/[،,]/).map((item) => item.trim()).filter(Boolean) }, ...(previous?.packages.slice(1) ?? [])] : (previous?.packages ?? []);
    const input: CreateOfferingInput = {
      ...(previous ?? {} as Offering), kind: value.kind!, title: value.title!, subtitle: value.subtitle!, description: value.description!,
      category: selectedCategory.name, categoryId: selectedCategory.id, companyId: this.profileCompanyId, companyName: this.profileCompanyName || this.profileCompanyId,
      city: value.city!, governorate: previous?.governorate ?? value.city!, area: value.area!, priceFrom: Number(value.priceFrom), priceUnit: value.priceUnit!,
      capacity: value.capacity ? Number(value.capacity) : undefined, minimumGuests: value.minimumGuests ? Number(value.minimumGuests) : undefined,
      duration: previous?.duration, amenities: previous?.amenities ?? [],
      images: (value.imageUrls ?? '').split(/\r?\n/).map((url) => url.trim()).filter(Boolean),
      packages, featured: previous?.featured ?? false, active: true, id: previous?.id,
    };
    try {
      await this.data.saveOffering(input);
      this.isOfferingFormOpen = false;
      await this.refresh();
      this.showToast('The service was saved to the API.');
    } catch (error) { this.showToast(error instanceof Error ? error.message : 'Could not save the service.'); }
  }

  async deleteOffering(item: Offering): Promise<void> {
    if (!window.confirm(`Delete “${item.title}” from the services API?`)) return;
    try { await this.data.removeOffering(item.id); await this.refresh(); }
    catch (error) { this.showToast(error instanceof Error ? error.message : 'Could not delete the service.'); }
  }

  async updateBooking(booking: Booking, status: BookingStatus): Promise<void> {
    if (!this.profileUserId) { this.showToast('Updating bookings requires your users.id from the shared account API.'); return; }
    try {
      const saved = await this.data.updateBookingStatus(booking.id, { status }, this.profileUserId);
      if (!saved) { this.showToast('This request cannot move to that status from its current state.'); return; }
      await this.refresh();
      this.showToast('Booking status updated.');
    } catch (error) { this.showToast(error instanceof Error ? error.message : 'Could not update booking status.'); }
  }

  async suggestPackage(): Promise<void> {
    try { this.packageSuggestion = await this.data.getSuggestedPackage(this.packageGuests); }
    catch (error) { this.showToast(error instanceof Error ? error.message : 'Could not load services.'); }
  }

  packagePrice(item: Offering): number { return item.priceUnit === 'person' ? item.priceFrom * this.packageGuests : item.priceFrom; }
  priceUnitLabel(unit: Offering['priceUnit']): string { return { event: 'event', person: 'person', hour: 'hour', day: 'day' }[unit]; }
  statusLabel(status: BookingStatus): string { return { pending: 'Awaiting response', confirmed: 'Confirmed', rejected: 'Declined', completed: 'Completed', cancelled: 'Cancelled' }[status]; }
  kindLabel(kind: OfferingKind): string { return { service: 'Service', venue: 'Venue', catering: 'Catering' }[kind]; }
  getPackageTotal(item: Offering): number {
    const selected = item.packages.find((pack) => pack.id === this.bookingForm.controls.packageId.value) ?? item.packages[0];
    const unit = selected?.priceUnit ?? item.priceUnit;
    const price = selected?.price ?? item.priceFrom;
    const guests = Number(this.bookingForm.controls.guestsCount.value || 0);
    const duration = this.durationHours(this.bookingForm.controls.startTime.value, this.bookingForm.controls.endTime.value);
    return price * (unit === 'person' ? guests : unit === 'hour' ? duration : 1);
  }
  private durationHours(start?: string | null, end?: string | null): number {
    if (!start || !end) return 1;
    const [startHour, startMinute] = start.split(':').map(Number);
    const [endHour, endMinute] = end.split(':').map(Number);
    return Math.max(1, (endHour * 60 + endMinute - startHour * 60 - startMinute) / 60);
  }
  setStatusFilter(filter: string): void { this.activeFilter = filter; }
  clearFilters(): void { this.search = ''; this.selectedArea = ''; this.categoryFilter = ''; this.activeFilter = 'All'; }
  showToast(message: string): void {
    this.toast = message;
    this.cdr.markForCheck();
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast = '', 4800);
  }
}

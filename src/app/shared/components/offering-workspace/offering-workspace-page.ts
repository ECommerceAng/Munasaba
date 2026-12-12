import { newestFirst } from '@core/models/newest-first';
import { ServiceReviewsService } from '../../../features/services/data-access/service-reviews.service';
import { ProductReview } from '../../../features/marketplace/data-access/marketplace.models';
import { ServiceWishlistService } from '../../../features/services/data-access/service-wishlist.service';
import { LanguageService } from '@core/i18n/language.service';
import { SharedModule } from '@shared/shared-module';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Component, computed, HostListener, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { combineLatest, Subscription } from 'rxjs';
import { Booking, BookingStatus, CreateBookingInput } from '../../../features/services/data-access/booking.model';
import { MemberFiveDataService } from '../../../features/services/data-access/member-five-data.service';
import { CreateOfferingInput, Offering, OfferingKind } from '../../../features/services/data-access/offering.model';
import { AuthService } from '../../../core/auth/auth.service';
import { TeamCategory, TeamEvent } from '../../../features/services/data-access/team-api.model';
import { ConfirmationService } from '../confirmation-dialog/confirmation.service';
import { FilterChip } from '../filter-panel';

type WorkspaceView = 'listing' | 'details' | 'booking' | 'manage' | 'manage-bookings';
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
    { src: 'https://cdn.pixabay.com/photo/2015/03/18/22/34/food-680180_1280.jpg', alt: 'A colorful catering buffet with sandwiches and desserts' },
    { src: 'https://cdn.pixabay.com/photo/2015/05/21/20/10/salad-777791_1280.jpg', alt: 'Fresh salads prepared for buffet service' },
    { src: 'https://cdn.pixabay.com/photo/2021/09/08/15/59/catering-6607210_1280.jpg', alt: 'Fresh gourmet dishes arranged for catering' },
    { src: 'https://cdn.pixabay.com/photo/2013/09/05/10/38/catering-179046_1280.jpg', alt: 'A buffet table with fresh dishes ready to serve' },
  ],
};

@Component({
  selector: 'app-offering-workspace-page',
  standalone: true,
  imports: [SharedModule],
  templateUrl: './offering-workspace-page.html',
})
export class OfferingWorkspacePage implements OnInit, OnDestroy {
  readonly language = inject(LanguageService);
  kind: OfferingKind = 'service';
  view: WorkspaceView = 'listing';
  private readonly offeringState = signal<Offering | undefined>(undefined);
  get offering(): Offering | undefined { return this.offeringState(); }
  set offering(value: Offering | undefined) { this.offeringState.set(value); }
  readonly offerings = signal<Offering[]>([]);
  readonly bookings = signal<Booking[]>([]);
  readonly activeBookingServiceIds = signal<string[]>([]);
  readonly unavailableBookingDates = signal<string[]>([]);
  readonly bookingAvailabilityLoading = signal(false);
  readonly bookingAvailabilityError = signal('');
  bookingCalendarOpen = false;
  bookingCalendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  readonly bookingWeekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  readonly reviewEligibleOfferingIds = signal<string[]>([]);
  search = '';
  selectedArea = '';
  categoryFilter = '';
  activeFilter = 'All';
  readonly toast = signal('');
  readonly loading = signal(false);
  readonly working = signal(false);
  readonly bookingError = signal('');
  readonly loadError = signal('');
  readonly requestedOfferingId = signal('');
  readonly apiNotice = signal('');
  readonly isOfferingFormOpen = signal(false);
  editingOfferingId?: string;
  private readonly packageSuggestionState = signal<{ title: string; items: Offering[]; estimatedTotal: number } | undefined>(undefined);
  get packageSuggestion(): { title: string; items: Offering[]; estimatedTotal: number } | undefined { return this.packageSuggestionState(); }
  set packageSuggestion(value: { title: string; items: Offering[]; estimatedTotal: number } | undefined) { this.packageSuggestionState.set(value); }
  packageGuests = 100;
  private readonly bookingSuccessState = signal<Booking | undefined>(undefined);
  get bookingSuccess(): Booking | undefined { return this.bookingSuccessState(); }
  set bookingSuccess(value: Booking | undefined) { this.bookingSuccessState.set(value); }
  readonly activeCategories = signal<TeamCategory[]>([]);
  readonly userEvents = signal<TeamEvent[]>([]);
  get linkedBookingEvent(): TeamEvent | undefined {
    const eventId = String(this.bookingForm.controls.eventId.value ?? '');
    return eventId ? this.userEvents().find((event) => String(event.id) === eventId) : undefined;
  }
  get bookingEventTimeMissing(): boolean {
    const event = this.linkedBookingEvent;
    return !!event && !(event.schedule ?? []).some((slot) => slot.startTime && slot.endTime);
  }
  readonly profileCompanyName = signal('');

  /** Resolved from the shared users API using the signed-in Firebase UID. */
  private readonly profileUserIdState = signal<string | null>(null);
  get profileUserId(): string | null { return this.profileUserIdState(); }
  set profileUserId(value: string | null) { this.profileUserIdState.set(value); }
  /** Resolved from the shared companies API using users.id. */
  private readonly profileCompanyIdState = signal<string | null>(null);
  get profileCompanyId(): string | null { return this.profileCompanyIdState(); }
  set profileCompanyId(value: string | null) { this.profileCompanyIdState.set(value); }

  readonly serviceCategoryOptions = ['Event Planning & Coordination', 'Decoration & Floral Styling', 'Photography & Videography', 'Sound & Stage Lighting', 'Transport & Setup'];
  readonly venueTypeOptions = ['Wedding & Banquet Halls', 'Hotels & Ballrooms', 'Outdoor Gardens & Estates', 'Conference & Meeting Rooms', 'Exhibition & Event Centers'];
  readonly venueAmenityOptions = ['Parking Included', 'AV Equipment & Screens', 'In-house Catering', 'Outdoor Area / Terrace', 'Bridal Suite & Dressing Room'];
  venueTypeFilters: string[] = [];
  venueAmenityFilters: string[] = [];
  venueGuestFilter = 0;
  venueMinPrice = 0;
  venueMaxPrice = 0;
  venueMinRating = 0;
  venueSort: 'newest' | 'price' | 'rating' = 'newest';
  cateringCategoryFilters: string[] = [];
  cateringMinPrice = 0;
  cateringMaxPrice = 0;
  cateringGuestRanges: string[] = [];
  cateringMinRating = 0;
  cateringDietFilters: string[] = [];
  cateringIncludeFilters: string[] = [];
  cateringGuestsFilter = 0;
  cateringSort: 'newest' | 'price' | 'rating' = 'newest';
  readonly cateringTypeOptions = ['International Buffet', 'Traditional Arabic Mansaf & Feast', 'Finger Food & Canapés', 'Coffee, Drinks & Hospitality', 'Live Cooking Stations', 'Desserts & Celebration Cakes'];
  readonly cateringGuestOptions = ['Under 50 guests', '50 - 100 guests', '100 - 250 guests', '250+ guests'];
  readonly cateringDietOptions = ['Halal Certified', 'Vegetarian Options', 'Gluten-Free Available'];
  readonly cateringIncludeOptions = ['Uniformed Waitstaff', 'Tableware & Linens', 'Setup & Cleaning'];
  readonly providerTypeOptions = [
    { value: 'verified', label: 'Verified providers' },
    { value: 'serviceProvider', label: 'Service companies' },
    { value: 'both', label: 'Multi-category companies' },
  ];
  serviceCategoryFilters: string[] = [];
  providerTypeFilters: string[] = [];
  serviceMinPrice = 0;
  serviceMaxPrice = 0;
  serviceMinRating = 0;
  serviceGuestsFilter = 0;
  serviceEventDate = '';
  venueCalendarOpen = false;
  venueGovernorateOpen = false;
  venueCalendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  flexibleEventDate = true;
  serviceSort: 'newest' | 'price' | 'rating' = 'newest';
  serviceViewMode: 'grid' | 'list' = 'grid';
  private readonly listingPage = signal(1);
  get servicePage(): number {
    const count = this.kind === 'venue' ? this.venuePageCount
      : this.kind === 'catering' ? this.cateringPageCount : this.servicePageCount;
    return Math.min(Math.max(1, this.listingPage()), count);
  }
  set servicePage(page: number) { this.listingPage.set(page); }
  readonly servicePageSize = 6;
  serviceDetailTab = 'overview';
  serviceGalleryIndex = 0;
  detailPackageId = '';
  detailEventDate = '';
  detailStartTime = '';
  detailGuests = 100;
  cateringDetailTab = 'menu';
  selectedEventId = '';
  readonly serviceDetailTabs = [
    { id: 'overview', label: 'Overview & Scope' }, { id: 'packages', label: 'Packages & Pricing' },
    { id: 'coverage', label: 'Covered Locations & Dates' }, { id: 'portfolio', label: 'Portfolio & Past Work' },
    { id: 'reviews', label: 'Customer Reviews' },
  ];
  readonly venueDetailTabs = [
    { id: 'overview', label: 'Overview & Layout' }, { id: 'capacity', label: 'Capacity & Amenities' },
    { id: 'availability', label: 'Availability Calendar' }, { id: 'equipment', label: 'Equipment & Catering' },
    { id: 'reviews', label: 'Customer Reviews' },
  ];
  readonly cateringDetailTabs = [
    { id: 'menu', label: 'Menu Packages' }, { id: 'staffing', label: 'Service & Staffing' },
    { id: 'terms', label: 'Terms & Minimum Order' }, { id: 'reviews', label: 'Customer Reviews' },
  ];
  private readonly serviceWishlist = computed(() => new Set(this.savedServices.ids()));

  readonly filters = ['All', 'Top rated', 'Lowest price'];
  readonly areas = ['All governorates', 'Ajloun', 'Amman', 'Aqaba', 'Balqa', 'Irbid', 'Jerash', 'Karak', "Ma'an", 'Madaba', 'Mafraq', 'Tafileh', 'Zarqa'];
  readonly today = new Date().toISOString().slice(0, 10);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  private reviewsApi=inject(ServiceReviewsService);readonly reviewRows = signal<ProductReview[]>([]);reviewRating=5;reviewText='';readonly reviewError = signal('');readonly reviewSaving = signal(false);
  get liveRating(){return this.reviewRows().length?Math.round(this.reviewRows().reduce((n,r)=>n+Number(r.rating),0)/this.reviewRows().length*10)/10:0;}
  async loadReviews(id:string){try{const rows=await this.reviewsApi.list(id);if(this.requestedOfferingId()===id){this.reviewRows.set(rows);}}catch{this.reviewError.set('Could not load reviews.');}}
  canReviewOffering(id: string): boolean { return this.reviewEligibleOfferingIds().includes(String(id)); }
  async submitServiceReview(){if(this.reviewSaving()||!this.offering)return;this.reviewSaving.set(true);this.reviewError.set('');try{await this.reviewsApi.save(this.offering.id,Number(this.reviewRating),this.reviewText);this.reviewText='';await this.loadReviews(this.offering.id);}catch(e){this.reviewError.set(e instanceof Error?e.message:'Could not save review.');}finally{this.reviewSaving.set(false);}}
  dismissReviewError(): void { this.reviewError.set(''); }

  private savedServices=inject(ServiceWishlistService);
  private confirmation=inject(ConfirmationService);
  private routeSubscription?: Subscription;
  private currentRouteKey = '';
  private readonly profileContextResolved = signal(false);
  private toastTimer?: ReturnType<typeof setTimeout>;
  private heroTimer?: ReturnType<typeof setInterval>;
  readonly heroSlideIndex = signal(0);

  readonly bookingForm = this.fb.group({
    eventDate: ['', Validators.required], startTime: ['', Validators.required], endTime: ['', Validators.required],
    eventType: ['', [Validators.required, Validators.minLength(3)]],
    guestsCount: [50, [Validators.required, Validators.min(1)]], location: ['', [Validators.required, Validators.minLength(2)]],
    packageId: [''], eventId: [''], menuSelection: [''], servingStyle: ['Buffet'], dietaryRequirements: [''], venueLayout: [''], specialRequirements: [''], setupAccessTime: [''], onSiteInspection: [false], extraFloralPillars: [false], venueAudio: [true], venueStageRigging: [true], venueBridalSuite: [true], venueLedScreens: [false], venueCateringChoice: ['In-house catering requested'], cateringVegetarian: [false], cateringKidsMeals: [false], cateringLiveStation: [false], cateringUniformedStaff: [false], cateringArabicCoffee: [false], cateringMocktailBar: [false],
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
      this.offerings.set([]);
      this.bookings.set([]);
      this.unavailableBookingDates.set([]);
      this.bookingAvailabilityLoading.set(false);
      this.bookingAvailabilityError.set('');
      this.bookingCalendarOpen = false;
      this.heroSlideIndex.set(0);
      this.startHeroAutoSlide();
      this.bookingSuccess = undefined;
      this.bookingError.set('');
      this.requestedOfferingId.set(params.get('id') ?? '');
      this.reviewRows.set([]);this.reviewError.set('');if(this.view==='details'&&this.requestedOfferingId())void this.loadReviews(this.requestedOfferingId());
      this.currentRouteKey = `${this.kind}/${this.view}/${this.requestedOfferingId()}`;
      const navigationState = this.router.getCurrentNavigation()?.extras.state as { selectedOffering?: Offering; eventDate?: string; eventId?: string | null; packageId?: string; guestsCount?: number; startTime?: string; specialRequirements?: string } | undefined;
      const historyState = typeof window !== 'undefined' ? window.history.state as { selectedOffering?: Offering; eventDate?: string; eventId?: string | null; packageId?: string; guestsCount?: number; startTime?: string; specialRequirements?: string } : undefined;
      if (navigationState?.eventDate) this.serviceEventDate = navigationState.eventDate;
      const selectedOffering = navigationState?.selectedOffering ?? historyState?.selectedOffering;
      const query = this.route.snapshot.queryParamMap;
      this.bookingForm.patchValue({eventId: query.get('eventId') || '', guestsCount: Number(query.get('guests')) || 50});
      this.offering = selectedOffering && selectedOffering.kind === this.kind
        && String(selectedOffering.id) === this.requestedOfferingId()
        && (this.view === 'details' || this.view === 'booking')
        ? selectedOffering : undefined;
      this.syncBookingPackageValidation(this.offering);
      if (this.view === 'booking') {
        const routeState = navigationState ?? historyState;
        this.bookingForm.patchValue({
          eventDate: routeState?.eventDate ?? this.serviceEventDate,
          eventId: query.get('eventId') || routeState?.eventId || '',
          packageId: query.get('packageId') || routeState?.packageId || '',
          guestsCount: Number(query.get('guests')) || routeState?.guestsCount || 50,
          startTime: routeState?.startTime ?? '',
          specialRequirements: routeState?.specialRequirements ?? '',
        });
        this.fillVenueAddress();
      }
      if (this.view === 'details' && this.kind === 'service') {
        this.serviceDetailTab = 'overview'; this.serviceGalleryIndex = 0; this.detailPackageId = '';
        this.detailEventDate = this.serviceEventDate;
      }
      if (this.view === 'details' && this.kind === 'catering') {
        this.cateringDetailTab = 'menu'; this.serviceGalleryIndex = 0; this.detailPackageId = '';
        this.detailEventDate = this.serviceEventDate;
        this.detailGuests = Math.max(100, selectedOffering?.minimumGuests ?? 1);
      }
      this.loadError.set('');
      // Hide the not-found state immediately while route data is being requested.
      this.loading.set(!this.offering);

      if (this.needsProfileContext && !this.profileContextResolved()) {
        void this.loadCategories(this.kind);
      } else {
        void this.loadCategoriesAndRefresh(this.requestedOfferingId());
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
    return this.view === 'manage' ? 'Manage Services' : this.view === 'manage-bookings' ? 'Manage Bookings' : titles[this.kind];
  }

  get collectionLabel(): string { return this.kind === 'venue' ? 'Venues' : this.kind === 'catering' ? 'Catering' : 'Services'; }
  get detailsPageName(): string { return this.kind === 'venue' ? 'Venue Details' : this.kind === 'catering' ? 'Catering Details' : 'Service Details'; }
  get bookingPageName(): string { return this.kind === 'venue' ? 'Venue Booking' : this.kind === 'catering' ? 'Catering Booking' : 'Service Booking'; }
  private get needsProfileContext(): boolean { return this.view === 'booking' || this.view === 'manage' || this.view === 'manage-bookings'; }
  get providerAccessRequired(): boolean { return (this.view === 'manage' || this.view === 'manage-bookings') && this.profileContextResolved() && !this.profileCompanyId; }
  get providerAccessTitle(): string { return this.view === 'manage-bookings' ? 'Review booking requests from a provider account' : 'Manage your services from a provider account'; }
  hasActiveBooking(serviceId: string): boolean { return this.activeBookingServiceIds().includes(serviceId); }

  get filteredOfferings(): Offering[] {
    let items = [...this.offerings()];
    const term = this.search.trim().toLowerCase();
    if (term) items = items.filter((item) => `${item.title} ${item.companyName} ${item.category} ${item.area} ${item.city} ${item.governorate}`.toLowerCase().includes(term));
    if (this.selectedArea) items = items.filter((item) => item.governorate === this.selectedArea);
    if (this.categoryFilter) items = items.filter((item) => item.category === this.categoryFilter);
    if (this.activeFilter === 'Top rated') items = [...items].sort((a, b) => b.rating - a.rating);
    else if (this.activeFilter === 'Lowest price') items = [...items].sort((a, b) => a.priceFrom - b.priceFrom);
    else items = newestFirst(items);
    return items;
  }

  get listingGuestFilter(): number {
    return this.kind === 'venue' ? this.venueGuestFilter
      : this.kind === 'catering' ? this.cateringGuestsFilter : this.serviceGuestsFilter;
  }

  setListingGuestFilter(value: number | string): void {
    const guestCount = Number(value) || 0;
    if (this.kind === 'venue') this.venueGuestFilter = guestCount;
    else if (this.kind === 'catering') this.cateringGuestsFilter = guestCount;
    else this.serviceGuestsFilter = guestCount;
    this.servicePage = 1;
  }

  get matchingServices(): Offering[] {
    const term = this.search.trim().toLowerCase();
    let items = this.offerings().filter((item) => item.kind === 'service');
    if (term) items = items.filter((item) => `${item.title} ${item.companyName} ${item.category} ${item.area} ${item.city} ${item.governorate}`.toLowerCase().includes(term));
    if (this.selectedArea) items = items.filter((item) => item.governorate === this.selectedArea);
    if (this.serviceCategoryFilters.length) items = items.filter((item) => this.serviceCategoryFilters.includes(this.serviceCategoryLabel(item)));
    if (this.serviceMinPrice > 0) items = items.filter((item) => item.priceFrom >= this.serviceMinPrice);
    if (this.serviceMaxPrice > 0) items = items.filter((item) => item.priceFrom <= this.serviceMaxPrice);
    if (this.serviceMinRating > 0) items = items.filter((item) => item.rating >= this.serviceMinRating);
    if (this.serviceGuestsFilter) items = items.filter((item) => !item.capacity || item.capacity >= this.serviceGuestsFilter);
    if (this.providerTypeFilters.length) items = items.filter((item) => this.providerTypeFilters.some((filter) => filter === 'verified' ? item.verifiedProvider : item.providerType === filter));
    if (this.serviceSort === 'rating') items.sort((a, b) => b.rating - a.rating);
    else if (this.serviceSort === 'price') items.sort((a, b) => a.priceFrom - b.priceFrom);
    else items = newestFirst(items);
    return items;
  }

  get matchingVenues(): Offering[] {
    const term = this.search.trim().toLowerCase();
    let items = this.offerings().filter((item) => item.kind === 'venue');
    if (term) items = items.filter((item) => `${item.title} ${item.companyName} ${item.category} ${item.city} ${item.area}`.toLowerCase().includes(term));
    if (this.selectedArea) items = items.filter((item) => item.governorate === this.selectedArea || item.city === this.selectedArea);
    if (this.venueTypeFilters.length) items = items.filter((item) => this.venueTypeFilters.some((type) => this.venueCategoryMatches(item.category, type)));
    if (this.venueGuestFilter) items = items.filter((item) => (item.capacity ?? 0) >= this.venueGuestFilter);
    if (this.venueMinPrice) items = items.filter((item) => item.priceFrom >= this.venueMinPrice);
    if (this.venueMaxPrice) items = items.filter((item) => item.priceFrom <= this.venueMaxPrice);
    if (this.venueMinRating) items = items.filter((item) => item.rating >= this.venueMinRating);
    if (this.venueAmenityFilters.length) items = items.filter((item) => this.venueAmenityFilters.every((amenity) => item.amenities.some((entry) => entry.toLowerCase().includes(amenity.toLowerCase().split(' ')[0]))));
    if (this.venueSort === 'price') items.sort((a,b) => a.priceFrom-b.priceFrom);
    else if (this.venueSort === 'rating') items.sort((a,b) => b.rating-a.rating);
    else items = newestFirst(items);
    return items;
  }
  get matchingCatering(): Offering[] {
    const term=this.search.trim().toLowerCase(); let items=this.offerings().filter(item=>item.kind==='catering');
    if(term) items=items.filter(item=>`${item.title} ${item.companyName} ${item.category} ${item.city} ${item.area}`.toLowerCase().includes(term));
    if(this.selectedArea) items=items.filter(item=>item.governorate===this.selectedArea||item.city===this.selectedArea);
    if(this.cateringCategoryFilters.length) items=items.filter(item=>this.cateringCategoryFilters.includes(this.cateringCategoryLabel(item)));
    if(this.cateringMinPrice) items=items.filter(item=>item.priceFrom>=this.cateringMinPrice);
    if(this.cateringMaxPrice) items=items.filter(item=>item.priceFrom<=this.cateringMaxPrice);
    if(this.cateringGuestRanges.length) items=items.filter(item=>this.cateringGuestRanges.some(range=>this.cateringOrderRangeMatches(item.minimumGuests ?? 0, range)));
    if(this.cateringMinRating) items=items.filter(item=>item.rating>=this.cateringMinRating);
    if(this.cateringDietFilters.length) items=items.filter(item=>this.cateringDietFilters.every(option=>this.cateringFeatureMatch(item,option)));
    if(this.cateringIncludeFilters.length) items=items.filter(item=>this.cateringIncludeFilters.every(option=>this.cateringFeatureMatch(item,option)));
    if(this.cateringGuestsFilter) items=items.filter(item=>(item.minimumGuests ?? 0)<=this.cateringGuestsFilter);
    if(this.cateringSort==='price') items.sort((a,b)=>a.priceFrom-b.priceFrom); else if(this.cateringSort==='rating') items.sort((a,b)=>b.rating-a.rating); else items = newestFirst(items);
    return items;
  }
  get cateringPageItems(): Offering[] { const start=(this.servicePage-1)*this.servicePageSize; return this.matchingCatering.slice(start,start+this.servicePageSize); }
  get cateringPageCount(): number { return Math.max(1,Math.ceil(this.matchingCatering.length/this.servicePageSize)); }
  cateringCategoryLabel(item: Offering): string { const c=(item.category+' '+item.title).toLowerCase(); if(/mansaf|arabic|feast|traditional/.test(c)) return 'Traditional Arabic Mansaf & Feast'; if(/canap|finger|cocktail/.test(c)) return 'Finger Food & Canapés'; if(/coffee|drink|hospitality|beverage/.test(c)) return 'Coffee, Drinks & Hospitality'; if(/live|station|bbq|grill/.test(c)) return 'Live Cooking Stations'; if(/dessert|cake|sweet|pastry/.test(c)) return 'Desserts & Celebration Cakes'; return 'International Buffet'; }
  private cateringFeatureMatch(item: Offering, feature: string): boolean { return [...item.amenities,...(item.menuItems ?? []).map(m=>m.name+' '+m.description),item.description].join(' ').toLowerCase().includes(feature.toLowerCase().split(' ')[0]); }
  private cateringOrderRangeMatches(minimumGuests: number, range: string): boolean { if(range==='under50')return minimumGuests<50; if(range==='50-100')return minimumGuests>=50&&minimumGuests<=100; if(range==='100-250')return minimumGuests>100&&minimumGuests<=250; return minimumGuests>250; }
  toggleCateringList(list:'category'|'diet'|'include'|'guest', value:string, checked:boolean): void { const target=list==='category'?this.cateringCategoryFilters:list==='diet'?this.cateringDietFilters:list==='include'?this.cateringIncludeFilters:this.cateringGuestRanges; const next=checked?[...new Set([...target,value])]:target.filter(x=>x!==value); if(list==='category')this.cateringCategoryFilters=next;else if(list==='diet')this.cateringDietFilters=next;else if(list==='include')this.cateringIncludeFilters=next;else this.cateringGuestRanges=next; this.servicePage=1; }
  resetCateringFilters(): void { this.search='';this.selectedArea='';this.serviceEventDate='';this.cateringCategoryFilters=[];this.cateringDietFilters=[];this.cateringIncludeFilters=[];this.cateringMinPrice=0;this.cateringMaxPrice=0;this.cateringGuestRanges=[];this.cateringMinRating=0;this.cateringGuestsFilter=0;this.servicePage=1; }
  get venuePageItems(): Offering[] { const start=(this.servicePage-1)*this.servicePageSize; return this.matchingVenues.slice(start,start+this.servicePageSize); }
  get venuePageCount(): number { return Math.max(1,Math.ceil(this.matchingVenues.length/this.servicePageSize)); }
  private createdAtOf(item: Offering): number {
    const value = Date.parse(item.apiRecord?.createdAt ?? '');
    return Number.isFinite(value) ? value : 0;
  }
  private venueCategoryMatches(category: string, type: string): boolean {
    const value=category.toLowerCase();
    if (type.startsWith('Wedding')) return /wedding|banquet|hall/.test(value);
    if (type.startsWith('Hotels')) return /hotel|ballroom|resort/.test(value);
    if (type.startsWith('Outdoor')) return /garden|outdoor|estate|terrace/.test(value);
    if (type.startsWith('Conference')) return /conference|meeting/.test(value);
    return /exhibition|event center|event centre/.test(value);
  }
  toggleVenueType(value: string, checked: boolean): void { this.venueTypeFilters=checked?[...new Set([...this.venueTypeFilters,value])]:this.venueTypeFilters.filter((item)=>item!==value); this.servicePage=1; }
  toggleVenueAmenity(value: string, checked: boolean): void { this.venueAmenityFilters=checked?[...new Set([...this.venueAmenityFilters,value])]:this.venueAmenityFilters.filter((item)=>item!==value); this.servicePage=1; }
  resetVenueFilters(): void { this.search='';this.selectedArea='';this.venueTypeFilters=[];this.venueAmenityFilters=[];this.venueGuestFilter=0;this.venueMinPrice=0;this.venueMaxPrice=0;this.venueMinRating=0;this.serviceEventDate='';this.flexibleEventDate=true;this.servicePage=1; }

  get venueCalendarTitle(): string {
    return this.venueCalendarMonth.toLocaleDateString(this.language.language() === 'ar' ? 'ar-JO' : 'en-JO', { month: 'long', year: 'numeric' });
  }
  get venueCalendarWeekdays(): string[] {
    const locale = this.language.language() === 'ar' ? 'ar-JO' : 'en-JO';
    return Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'short' }));
  }
  get venueCalendarCells(): Array<{ date: string; day: number } | null> {
    const year = this.venueCalendarMonth.getFullYear();
    const month = this.venueCalendarMonth.getMonth();
    const offset = (new Date(year, month, 1).getDay() + 6) % 7;
    const days = new Date(year, month + 1, 0).getDate();
    return [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => ({ date: `${year}-${String(month + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`, day: i + 1 }))];
  }
  openVenueCalendar(): void {
    const [year, month] = (this.serviceEventDate || this.today).split('-').map(Number);
    this.venueCalendarMonth = new Date(year, month - 1, 1);
    this.venueCalendarOpen = !this.venueCalendarOpen;
  }
  @HostListener('document:click', ['$event'])
  closeVenueCalendarOnOutsideClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (this.venueCalendarOpen && !target?.closest('.venue-date-picker')) this.venueCalendarOpen = false;
    if (this.venueGovernorateOpen && !target?.closest('.venue-governorate-picker')) this.venueGovernorateOpen = false;
  }
  @HostListener('document:keydown.escape')
  closeVenueCalendarOnEscape(): void { this.venueCalendarOpen = false; this.venueGovernorateOpen = false; }
  selectVenueGovernorate(area: string): void { this.selectedArea = area === 'All governorates' ? '' : area; this.venueGovernorateOpen = false; }
  moveVenueCalendar(direction: number): void {
    this.venueCalendarMonth = new Date(this.venueCalendarMonth.getFullYear(), this.venueCalendarMonth.getMonth() + direction, 1);
  }
  get previousVenueMonthDisabled(): boolean {
    const [year, month] = this.today.split('-').map(Number);
    return this.venueCalendarMonth <= new Date(year, month - 1, 1);
  }
  selectVenueDate(date: string): void {
    if (date < this.today) return;
    this.serviceEventDate = date;
    this.flexibleEventDate = false;
    this.venueCalendarOpen = false;
  }

  get servicePageItems(): Offering[] {
    const start = (this.servicePage - 1) * this.servicePageSize;
    return this.matchingServices.slice(start, start + this.servicePageSize);
  }
  get servicePageCount(): number { return Math.max(1, Math.ceil(this.matchingServices.length / this.servicePageSize)); }
  get servicePriceCeiling(): number { return Math.max(100, ...this.offerings().filter((item) => item.kind === 'service').map((item) => item.priceFrom)); }
  get venuePriceCeiling(): number { return Math.max(100, ...this.offerings().filter((item) => item.kind === 'venue').map((item) => item.priceFrom)); }
  get hasServiceFilters(): boolean { return Boolean(this.search || this.selectedArea || this.serviceCategoryFilters.length || this.providerTypeFilters.length || this.serviceMinPrice || this.serviceMaxPrice || this.serviceMinRating || this.serviceGuestsFilter); }

  get currencyLabel(): string { return 'JOD'; }
  get categories(): TeamCategory[] { return this.activeCategories(); }
  get listingCategories(): string[] { return [...new Set(this.offerings().map((item) => item.category).filter(Boolean))].sort(); }
  get hasActiveFilters(): boolean { return Boolean(this.search || this.selectedArea || this.categoryFilter || this.activeFilter !== 'All'); }
  get heroGalleryImages(): readonly HeroPhoto[] { return HERO_PHOTOS[this.kind]; }
  get activeHeroPhoto(): HeroPhoto { return this.heroGalleryImages[this.heroSlideIndex()]; }
  get heroPhotoTitle(): string {
    const captions: Record<OfferingKind, string[]> = {
      venue: ['A beautiful space for your celebration', 'Thoughtful details for your special day', 'A table set for gathering', 'Room for every kind of event', 'A warm welcome for your guests'],
      service: ['The finishing touches make the day', 'Thoughtful details, beautifully arranged', 'A team to bring your plans together', 'Make your celebration memorable', 'Find the right people for your event'],
      catering: ['A menu made for sharing', 'Fresh details for the celebration', 'A table everyone can gather around', 'Made to bring people together', 'A little something for every guest'],
    };
    return captions[this.kind][this.heroSlideIndex()] ?? captions[this.kind][0];
  }

  changeHeroSlide(direction: -1 | 1): void {
    const length = this.heroGalleryImages.length;
    this.heroSlideIndex.set((this.heroSlideIndex() + direction + length) % length);
    this.startHeroAutoSlide();
  }

  showHeroSlide(index: number): void {
    this.heroSlideIndex.set(index);
    this.startHeroAutoSlide();
  }

  startHeroAutoSlide(): void {
    this.pauseHeroAutoSlide();
    if (this.view !== 'listing' || (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    this.heroTimer = setInterval(() => {
      this.heroSlideIndex.set((this.heroSlideIndex() + 1) % this.heroGalleryImages.length);
    }, 4000);
  }

  pauseHeroAutoSlide(): void {
    if (this.heroTimer) clearInterval(this.heroTimer);
    this.heroTimer = undefined;
  }

  async refresh(routeId?: string | null): Promise<void> {
    const requestKey = `${this.kind}/${this.view}/${routeId ?? this.route.snapshot.paramMap.get('id') ?? ''}`;
    this.loading.set(true);

    this.loadError.set('');
    this.apiNotice.set('');
    try {
      if (this.view === 'details' || this.view === 'booking') {
        const id = routeId ?? this.route.snapshot.paramMap.get('id');
        if (!id) throw new Error('The service ID is missing from this route.');
        this.requestedOfferingId.set(id);
        if (this.offering && String(this.offering.id) === String(id) && this.offering.kind === this.kind) {
          this.syncBookingPackageValidation(this.offering);
          if (this.view === 'booking') await this.loadUnavailableBookingDates(id, requestKey);
          return;
        }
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
        this.fillVenueAddress();
        this.syncBookingPackageValidation(this.offering);
        if (this.view === 'booking') await this.loadUnavailableBookingDates(id, requestKey);
        if (this.kind === 'catering' && this.view === 'details' && this.detailGuests < (detail.minimumGuests ?? 1)) this.detailGuests = detail.minimumGuests ?? 1;
        if (this.kind === 'catering' && this.view === 'booking' && Number(this.bookingForm.controls.guestsCount.value ?? 0) < (detail.minimumGuests ?? 1)) this.bookingForm.controls.guestsCount.setValue(detail.minimumGuests ?? 1);

      } else if (this.view === 'manage') {
        if (!this.profileCompanyId) throw new Error('This page is for service providers. Sign in with a service-provider account linked to an approved company in the shared Accounts API.');
        this.offerings.set((await this.data.getManageableOfferings(this.profileCompanyId)).map((item) => this.withCategoryLabel(item)));
      } else if (this.view === 'manage-bookings') {
        if (!this.profileCompanyId) throw new Error('This page is for service providers. Sign in with a service-provider account linked to an approved company in the shared Accounts API.');
        this.bookings.set(await this.data.getSellerBookings(this.profileCompanyId));
      } else {
        const result = await this.data.getMarketplaceOfferings(this.kind);
        if (requestKey !== this.currentRouteKey) return;
        this.offerings.set(result.offerings
          .filter((item) => item.kind === this.kind)
          .map((item) => this.withCategoryLabel(item)));

        if (this.offerings().length === 0 && result.invalidRecords > 0) {
          this.apiNotice.set(`The API is responding, but ${result.invalidRecords} service records have incomplete or invalid fields. Correct those records in MockAPI, then reload the page.`);
        }
      }
    } catch (error) {
      if (requestKey !== this.currentRouteKey) return;
      this.loadError.set(error instanceof Error ? error.message : 'Could not load data from the API.');
      if (!this.providerAccessRequired) this.showToast(this.loadError());
    } finally {
      // Every route attempt must leave the loading state, including a request that
      // completed after Angular already emitted a newer data/paramMap snapshot.
      this.loading.set(false);

    }
  }

  private async loadUnavailableBookingDates(serviceId: string, requestKey: string): Promise<void> {
    this.bookingAvailabilityLoading.set(true);
    this.bookingAvailabilityError.set('');
    try {
      const dates = await this.data.getUnavailableBookingDates(serviceId);
      if (requestKey !== this.currentRouteKey || this.view !== 'booking' || this.offering?.id !== serviceId) return;
      this.unavailableBookingDates.set(dates);
      const eventDateControl = this.bookingForm.controls.eventDate;
      const selectedDate = eventDateControl.value;
      const currentErrors = { ...(eventDateControl.errors ?? {}) };
      delete currentErrors['unavailableDate'];
      if (selectedDate && dates.includes(selectedDate)) currentErrors['unavailableDate'] = true;
      eventDateControl.setErrors(Object.keys(currentErrors).length ? currentErrors : null);
    } catch {
      if (requestKey === this.currentRouteKey) this.bookingAvailabilityError.set('Could not load the unavailable dates. We will check availability again when you submit.');
    } finally {
      if (requestKey === this.currentRouteKey) this.bookingAvailabilityLoading.set(false);
    }
  }

  retryBookingAvailability(): void {
    if (this.offering && this.view === 'booking') {
      void this.loadUnavailableBookingDates(this.offering.id, this.currentRouteKey);
    }
  }

  get bookingCalendarTitle(): string {
    return this.bookingCalendarMonth.toLocaleDateString(this.language.language() === 'ar' ? 'ar-JO' : 'en-JO', { month: 'long', year: 'numeric' });
  }
  get bookingCalendarCells(): Array<{ date: string; day: number } | null> {
    const year = this.bookingCalendarMonth.getFullYear();
    const month = this.bookingCalendarMonth.getMonth();
    const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ date: string; day: number } | null> = Array(firstWeekday).fill(null);
    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(year, month, day);
      cells.push({ date: `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`, day: date.getDate() });
    }
    return cells;
  }
  get selectedBookingDateLabel(): string {
    const value = this.bookingForm.controls.eventDate.value;
    if (!value) return '';
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day).toLocaleDateString(this.language.language() === 'ar' ? 'ar-JO' : 'en-JO', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  }
  isBookingDateUnavailable(date: string): boolean { return date < this.today || this.unavailableBookingDates().includes(date); }
  isSelectedBookingDate(date: string): boolean { return this.bookingForm.controls.eventDate.value === date; }
  toggleBookingCalendar(): void {
    if (this.bookingCalendarOpen) { this.bookingCalendarOpen = false; return; }
    const value = this.bookingForm.controls.eventDate.value;
    const [year, month] = value ? value.split('-').map(Number) : this.today.split('-').map(Number);
    this.bookingCalendarMonth = new Date(year, month - 1, 1);
    this.bookingCalendarOpen = true;
  }
  moveBookingCalendar(direction: -1 | 1): void {
    this.bookingCalendarMonth = new Date(this.bookingCalendarMonth.getFullYear(), this.bookingCalendarMonth.getMonth() + direction, 1);
  }
  get previousBookingMonthDisabled(): boolean {
    const [year, month] = this.today.split('-').map(Number);
    const currentMonth = new Date(year, month - 1, 1);
    return this.bookingCalendarMonth <= currentMonth;
  }
  selectBookingDate(date: string): void {
    if (this.isBookingDateUnavailable(date) || this.bookingAvailabilityLoading() || this.bookingAvailabilityError()) return;
    const control = this.bookingForm.controls.eventDate;
    control.setValue(date);
    control.markAsTouched();
    if (control.errors?.['unavailableDate']) {
      const errors = { ...control.errors };
      delete errors['unavailableDate'];
      control.setErrors(Object.keys(errors).length ? errors : null);
    }
    control.updateValueAndValidity();
    this.bookingCalendarOpen = false;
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
      if (this.kind === kind) this.activeCategories.set(categories);
    } catch (error) {
      if (this.kind === kind) this.activeCategories.set([]);
      this.showToast(error instanceof Error ? error.message : 'Could not load categories.');
    } finally {

    }
  }

  private async loadSignedInContext(): Promise<void> {
    try {
      await this.auth.ready;
      const firebaseUid = this.auth.firebaseUser()?.uid;
      if (firebaseUid && ['customer','serviceProvider'].includes(this.auth.profile()?.role || '')) {
        const context = await this.data.getSignedInUser(firebaseUid);
        this.profileUserId = context.user.id;
        this.profileCompanyId = context.serviceCompany?.id ?? null;
        this.profileCompanyName.set(context.serviceCompany?.name ?? '');

        if (this.auth.profile()?.role === 'customer') {
          try {
            const [activeIds, myBookings] = await Promise.all([
              this.data.getActiveBookingServiceIds(context.user.id),
              this.data.getMyBookings(context.user.id),
            ]);
            this.activeBookingServiceIds.set(activeIds);
            this.reviewEligibleOfferingIds.set(myBookings
              .filter((booking) => booking.status === 'completed' && booking.bookingType === this.kind)
              .map((booking) => String(booking.serviceId)));
          } catch {
            this.activeBookingServiceIds.set([]);
            this.reviewEligibleOfferingIds.set([]);
          }
        }

        try {
          this.userEvents.set(await this.data.getUserEvents(context.user.id));
          const linkedEventId = this.bookingForm.controls.eventId.value;
          if (this.view === 'booking') {
            // An event passed from My Events always wins. Otherwise, prefill from
            // the nearest upcoming saved event so customers do not retype it.
            const event = linkedEventId
              ? this.userEvents().find((candidate) => String(candidate.id) === linkedEventId)
              : this.nearestUpcomingEvent(this.userEvents());
            if (event) {
              this.selectedEventId = String(event.id);
              this.applyBookingEvent(String(event.id));
            }
          }
        }
        catch { this.userEvents.set([]); }
      }
    } catch (error) {
      this.showToast(error instanceof Error ? error.message : 'Could not load your shared account profile.');
    } finally {
      this.profileContextResolved.set(true);
      if (this.needsProfileContext) await this.refresh();
    }
  }

  private nearestUpcomingEvent(events: TeamEvent[]): TeamEvent | undefined {
    const today = new Date().toLocaleDateString('en-CA');
    const eligible = events.filter((event) => !['completed', 'cancelled'].includes(event.status) && (event.endDate || event.startDate) >= today);
    return [...eligible].sort((a, b) => {
      return a.startDate.localeCompare(b.startDate);
    })[0];
  }

  private withCategoryLabel(item: Offering): Offering {
    const category = this.activeCategories().find((candidate) => candidate.id === item.categoryId);
    return category && item.category === item.categoryId ? { ...item, category: category.name } : item;
  }

  openDetails(item: Offering): void { void this.router.navigate([this.basePath, item.id], { state: { selectedOffering: item, eventDate: this.serviceEventDate }, queryParamsHandling: 'preserve' }); }
  openBooking(item: Offering, prefill: { eventDate?: string; eventId?: string | null; packageId?: string; guestsCount?: number; startTime?: string; specialRequirements?: string } = {}): void {
    void this.router.navigate([this.basePath, item.id, 'book'], { state: { selectedOffering: item, ...prefill }, queryParamsHandling: 'preserve' });
  }
  openBookingLinkedToEvent(item: Offering): void {
    if (!this.profileUserId) {
      this.showToast('Sign in as a customer to link this booking to an event.');
      return;
    }
    const events = this.userEvents();
    if (!events.length) {
      this.showToast('There are no saved events to link yet. Create an event first.');
      return;
    }
    const eventId = events.find((event) => event.id === this.selectedEventId)?.id ?? events[0].id;
    this.openBooking(item, { eventId, packageId: this.detailPackageId || item.packages[0]?.id });
  }
  applyBookingEvent(eventId: string): void {
    const id = String(eventId ?? '').trim();
    this.bookingForm.controls.eventId.setValue(id);
    const event = this.userEvents().find((candidate) => String(candidate.id) === id);
    if (!event) return;

    const location = event.location ?? {};
    const address = typeof location['address'] === 'string' ? location['address'].trim() : '';
    const city = typeof location['city'] === 'string' ? location['city'].trim() : '';
    const eventLocation = [address, city].filter(Boolean).join(', ');
    const firstScheduleSlot = [...(event.schedule ?? [])]
      .filter((slot) => slot.startTime && slot.endTime)
      .sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
    this.bookingForm.patchValue({
      eventType: this.bookingEventType(event.eventType),
      eventDate: event.startDate,
      startTime: firstScheduleSlot?.startTime ?? '',
      endTime: firstScheduleSlot?.endTime ?? '',
      guestsCount: event.guestsCount,
      ...(this.offering?.kind === 'venue' || !eventLocation ? {} : { location: eventLocation }),
    });
    // The venue address belongs to the selected listing; keep it separate from the customer's event location.
    this.fillVenueAddress();
  }
  toggleBookingEvent(checked: boolean, eventId: string): void {
    this.applyBookingEvent(checked ? eventId : '');
  }
  private bookingEventType(eventType: string): string {
    const labels: Record<string, string> = {
      wedding: 'Wedding / Reception', birthday: 'Birthday', graduation: 'Graduation',
      conference: 'Conference', meeting: 'Corporate event', exhibition: 'Other', other: 'Other',
    };
    const suggested = labels[eventType.trim().toLowerCase()] ?? eventType;
    const supported = this.offering?.supportedEventTypes ?? [];
    return supported.find((option) => option.toLowerCase() === suggested.toLowerCase()) ?? suggested;
  }
  selectBookingEvent(): void {
    if (!this.userEvents().length) {
      this.showToast('There are no saved events to link yet. Create an event first.');
      return;
    }
    const eventId = this.bookingForm.controls.eventId.value || this.selectedEventId || this.userEvents()[0].id;
    this.applyBookingEvent(eventId);
  }
  get basePath(): string { return this.kind === 'venue' ? '/venues' : this.kind === 'catering' ? '/catering' : '/services'; }

  serviceCategoryLabel(item: Offering): string {
    const category = item.category.toLowerCase();
    if (/plan|coordination|outdoor/.test(category)) return 'Event Planning & Coordination';
    if (/floral|styling|decoration|decor/.test(category)) return 'Decoration & Floral Styling';
    if (/photo|video/.test(category)) return 'Photography & Videography';
    if (/sound|stage|light/.test(category)) return 'Sound & Stage Lighting';
    if (/transport|setup/.test(category)) return 'Transport & Setup';
    return item.category;
  }
  countServicesForCategory(category: string): number { return this.offerings().filter((item) => item.kind === 'service' && this.serviceCategoryLabel(item) === category).length; }
  toggleServiceCategory(category: string, checked: boolean): void { this.serviceCategoryFilters = checked ? [...new Set([...this.serviceCategoryFilters, category])] : this.serviceCategoryFilters.filter((item) => item !== category); this.servicePage = 1; }
  toggleProviderType(filter: string, checked: boolean): void { this.providerTypeFilters = checked ? [...new Set([...this.providerTypeFilters, filter])] : this.providerTypeFilters.filter((item) => item !== filter); this.servicePage = 1; }
  resetServiceFilters(): void {
    this.search = ''; this.selectedArea = ''; this.serviceCategoryFilters = []; this.providerTypeFilters = [];
    this.serviceMinPrice = 0; this.serviceMaxPrice = 0; this.serviceMinRating = 0; this.serviceGuestsFilter = 0; this.serviceEventDate = ''; this.flexibleEventDate = true; this.servicePage = 1;
  }
  /** Removable chips for the shared filter panel; each one clears a single filter value. */
  get serviceFilterChips(): FilterChip[] {
    const chips = this.commonFilterChips();
    this.serviceCategoryFilters.forEach((value) => chips.push({ label: value, remove: () => this.toggleServiceCategory(value, false) }));
    this.providerTypeOptions.filter((option) => this.providerTypeFilters.includes(option.value))
      .forEach((option) => chips.push({ label: option.label, remove: () => this.toggleProviderType(option.value, false) }));
    this.pushPriceChip(chips, this.serviceMinPrice, this.serviceMaxPrice, () => { this.serviceMinPrice = 0; this.serviceMaxPrice = 0; });
    this.pushRatingChip(chips, this.serviceMinRating, () => { this.serviceMinRating = 0; });
    if (this.serviceGuestsFilter) chips.push({ label: this.serviceGuestsFilter + '+ guests', remove: () => this.setListingGuestFilter(0) });
    this.pushDateChip(chips);
    return chips;
  }
  get venueFilterChips(): FilterChip[] {
    const chips = this.commonFilterChips();
    this.venueTypeFilters.forEach((value) => chips.push({ label: value, remove: () => this.toggleVenueType(value, false) }));
    if (this.venueGuestFilter) chips.push({ label: this.venueGuestFilter + '+ guests', remove: () => this.setListingGuestFilter(0) });
    this.pushPriceChip(chips, this.venueMinPrice, this.venueMaxPrice, () => { this.venueMinPrice = 0; this.venueMaxPrice = 0; });
    this.pushRatingChip(chips, this.venueMinRating, () => { this.venueMinRating = 0; });
    this.pushDateChip(chips);
    this.venueAmenityFilters.forEach((value) => chips.push({ label: value, remove: () => this.toggleVenueAmenity(value, false) }));
    return chips;
  }
  get cateringFilterChips(): FilterChip[] {
    const chips = this.commonFilterChips();
    const guestRanges = ['under50', '50-100', '100-250', '250+'];
    this.cateringCategoryFilters.forEach((value) => chips.push({ label: value, remove: () => this.toggleCateringList('category', value, false) }));
    this.pushPriceChip(chips, this.cateringMinPrice, this.cateringMaxPrice, () => { this.cateringMinPrice = 0; this.cateringMaxPrice = 0; });
    guestRanges.forEach((range, index) => {
      if (this.cateringGuestRanges.includes(range)) chips.push({ label: this.cateringGuestOptions[index], remove: () => this.toggleCateringList('guest', range, false) });
    });
    if (this.cateringGuestsFilter) chips.push({ label: this.cateringGuestsFilter + '+ guests', remove: () => this.setListingGuestFilter(0) });
    this.pushRatingChip(chips, this.cateringMinRating, () => { this.cateringMinRating = 0; });
    this.pushDateChip(chips);
    this.cateringDietFilters.forEach((value) => chips.push({ label: value, remove: () => this.toggleCateringList('diet', value, false) }));
    this.cateringIncludeFilters.forEach((value) => chips.push({ label: value, remove: () => this.toggleCateringList('include', value, false) }));
    return chips;
  }
  private commonFilterChips(): FilterChip[] {
    const chips: FilterChip[] = [];
    if (this.search.trim()) chips.push({ label: '“' + this.search.trim() + '”', remove: () => { this.search = ''; this.servicePage = 1; } });
    if (this.selectedArea) chips.push({ label: this.selectedArea, remove: () => { this.selectedArea = ''; this.servicePage = 1; } });
    return chips;
  }
  private pushPriceChip(chips: FilterChip[], min: number, max: number, clear: () => void): void {
    if (!min && !max) return;
    const label = max ? (min || 0) + ' – ' + max + ' JOD' : min + '+ JOD';
    chips.push({ label, remove: () => { clear(); this.servicePage = 1; } });
  }
  private pushRatingChip(chips: FilterChip[], rating: number, clear: () => void): void {
    if (rating) chips.push({ label: '★ ' + rating + '+', remove: () => { clear(); this.servicePage = 1; } });
  }
  private pushDateChip(chips: FilterChip[]): void {
    if (this.serviceEventDate) chips.push({ label: this.serviceEventDate, remove: () => { this.serviceEventDate = ''; this.flexibleEventDate = true; this.servicePage = 1; } });
  }
  private scrollToResults(): void {
    document.querySelector('.service-results-column')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  searchServices(): void { this.servicePage = 1; this.scrollToResults(); }
  setServicePage(page: number): void {
    const pageCount = this.kind === 'venue' ? this.venuePageCount
      : this.kind === 'catering' ? this.cateringPageCount : this.servicePageCount;
    this.servicePage = Math.min(Math.max(1, page), pageCount);
    this.scrollToResults();
  }
  async toggleWishlist(item: Offering): Promise<void> {
    if(!this.auth.canUseCustomerFeatures()){void this.router.navigate(['/account/login'],{queryParams:{returnUrl:this.basePath+'/'+item.id}});return;}
    try{await this.savedServices.toggle(item.id);this.showToast(this.serviceWishlist().has(item.id)?'Added to your wishlist.':'Removed from your wishlist.');}catch(e){this.showToast(e instanceof Error?e.message:'Could not save this service.');}
  }
  isWishlisted(item: Offering): boolean { return this.serviceWishlist().has(item.id); }
  selectServiceTab(tab: string): void { this.serviceDetailTab = tab; }
  selectCateringTab(tab: string): void { this.cateringDetailTab = tab; }
  isReviewTabActive(): boolean {
    return this.view === 'details' && (this.kind === 'catering'
      ? this.cateringDetailTab === 'reviews'
      : this.serviceDetailTab === 'reviews');
  }
  setServiceGalleryImage(index: number): void { this.serviceGalleryIndex = index; }
  detailPackagePrice(item: Offering): number { return item.packages.find((pack) => pack.id === this.detailPackageId)?.price ?? item.packages[0]?.price ?? item.priceFrom; }
  detailPackageName(item: Offering): string { return item.packages.find((pack) => pack.id === this.detailPackageId)?.name ?? item.packages[0]?.name ?? 'Custom service'; }
  cateringIncluded(item: Offering, terms: string[]): boolean {
    const text = [...item.amenities, ...item.packages.flatMap((pack) => pack.includes)].join(' ').toLowerCase();
    return terms.some((term) => text.includes(term.toLowerCase()));
  }
  openCateringBooking(item: Offering): void {
    this.openBooking(item, { packageId: this.detailPackageId || undefined });
  }
  toggleCateringMenu(packageId: string): void {
    this.detailPackageId = this.detailPackageId === packageId ? '' : packageId;
  }
  detailPriceUnit(item: Offering): Offering['priceUnit'] { return item.packages.find((pack) => pack.id === this.detailPackageId)?.priceUnit ?? item.packages[0]?.priceUnit ?? item.priceUnit; }
  estimatedServiceCost(item: Offering): number {
    const pack = item.packages.find((entry) => entry.id === this.detailPackageId) ?? item.packages[0];
    const price = pack?.price ?? item.priceFrom;
    const unit = pack?.priceUnit ?? item.priceUnit;
    return price * (unit === 'person' ? Math.max(1, Number(this.detailGuests) || 1) : 1);
  }
  /** Use a photo that matches the offering type/category even if a MockAPI seed row has a mismatched image. */
  offeringImage(item: Offering, imageIndex = 0): string {
    const images = this.offeringImages(item);
    return images[imageIndex % images.length];
  }
  offeringImages(item: Offering): string[] {
    const category = item.category.toLowerCase();
    if (item.kind === 'catering') return ['https://cdn.pixabay.com/photo/2013/09/05/10/38/catering-179046_1280.jpg', 'https://cdn.pixabay.com/photo/2015/03/18/22/34/food-680180_1280.jpg', 'https://cdn.pixabay.com/photo/2015/05/21/20/10/salad-777791_1280.jpg', 'https://cdn.pixabay.com/photo/2021/09/08/15/59/catering-6607210_1280.jpg'];
    if (item.kind === 'venue') return ['https://cdn.pixabay.com/photo/2016/03/08/10/30/wedding-1243717_1280.jpg', 'https://cdn.pixabay.com/photo/2016/03/27/20/54/wedding-reception-1284245_1280.jpg', 'https://cdn.pixabay.com/photo/2020/09/18/21/13/wedding-photography-5582980_1280.jpg', 'https://cdn.pixabay.com/photo/2016/02/01/18/27/wedding-table-1174141_1280.jpg'];
    if (/floral|styling|decoration|decor/.test(category)) return ['https://cdn.pixabay.com/photo/2020/09/18/21/13/wedding-photography-5582980_1280.jpg', 'https://cdn.pixabay.com/photo/2016/03/27/20/54/wedding-reception-1284245_1280.jpg', 'https://cdn.pixabay.com/photo/2016/02/01/18/27/wedding-table-1174141_1280.jpg', 'https://cdn.pixabay.com/photo/2016/03/08/10/30/wedding-1243717_1280.jpg'];
    if (/photo|video/.test(category)) return ['https://cdn.pixabay.com/photo/2015/09/12/20/24/photo-937262_1280.jpg', 'https://cdn.pixabay.com/photo/2016/03/27/20/54/wedding-reception-1284245_1280.jpg', 'https://cdn.pixabay.com/photo/2020/09/18/21/13/wedding-photography-5582980_1280.jpg', 'https://cdn.pixabay.com/photo/2016/03/08/10/30/wedding-1243717_1280.jpg'];
    if (/sound|stage|light/.test(category)) return ['https://cdn.pixabay.com/photo/2017/08/25/11/35/concert-2679857_1280.jpg', 'https://cdn.pixabay.com/photo/2014/08/07/13/28/marquee-412381_1280.jpg', 'https://cdn.pixabay.com/photo/2016/03/08/10/30/wedding-1243717_1280.jpg', 'https://cdn.pixabay.com/photo/2016/03/27/20/54/wedding-reception-1284245_1280.jpg'];
    return ['https://cdn.pixabay.com/photo/2016/03/08/10/30/wedding-1243717_1280.jpg', 'https://cdn.pixabay.com/photo/2020/09/18/21/13/wedding-photography-5582980_1280.jpg', 'https://cdn.pixabay.com/photo/2016/03/27/20/54/wedding-reception-1284245_1280.jpg', 'https://cdn.pixabay.com/photo/2014/08/07/13/28/marquee-412381_1280.jpg'];
  }

  private fillVenueAddress(): void {
    if (this.view !== 'booking' || this.offering?.kind !== 'venue' || this.bookingForm.controls.location.value?.trim()) return;
    const venue = this.offering;
    const address = venue.apiRecord?.location.address || [venue.area, venue.city].filter(Boolean).join(', ');
    this.bookingForm.controls.location.setValue(address);
  }

  private rejectBooking(message: string): void {
    this.bookingError.set(message);
    document.querySelector<HTMLElement>('.workspace [formcontrolname].ng-invalid')?.focus();
  }

  async submitBooking(): Promise<void> {
    if (this.working() || this.bookingSuccess) return;
    this.bookingError.set('');
    this.bookingForm.markAllAsTouched();
    if (this.bookingAvailabilityLoading()) { this.rejectBooking('Availability is still being checked. Please wait and try again.'); return; }
    if (this.bookingAvailabilityError()) { this.rejectBooking('Check date availability before sending this booking request.'); return; }
    const selectedDate = this.bookingForm.controls.eventDate.value;
    if (selectedDate && this.unavailableBookingDates().includes(selectedDate)) { this.bookingForm.controls.eventDate.setErrors({ ...this.bookingForm.controls.eventDate.errors, unavailableDate: true }); this.rejectBooking('This date is already booked or unavailable. Choose another date.'); return; }
    if (this.bookingForm.invalid) { this.rejectBooking('Your request has not been sent. Complete the required event type, date, start and end times, guest count, and address.'); return; }
    if (!this.offering) { this.rejectBooking('The listing is still loading. Please try again.'); return; }
    if (!this.profileUserId) { this.rejectBooking('Your account is still loading. Please wait and submit again.'); return; }
    if (this.hasActiveBooking(this.offering.id)) { this.rejectBooking('You already have an active request for this listing. Track it in My Bookings.'); return; }
    const value = this.bookingForm.getRawValue();
    if (value.eventDate && value.eventDate < this.today) { this.bookingForm.controls.eventDate.setErrors({ pastDate: true }); this.rejectBooking('Choose today or a future date. Your request has not been sent.'); return; }
    if (!Number.isInteger(Number(value.guestsCount))) { this.bookingForm.controls.guestsCount.setErrors({ integer: true }); this.rejectBooking('Enter a whole guest count. Your request has not been sent.'); return; }
    if (this.offering.kind === 'catering' && this.offering.minimumGuests && Number(value.guestsCount) < this.offering.minimumGuests) { this.bookingForm.controls.guestsCount.setErrors({ minimumOrder: true }); this.rejectBooking('The guest count is below the minimum order. Your request has not been sent.'); return; }
    if (value.startTime && value.endTime && value.endTime <= value.startTime) { this.bookingForm.controls.endTime.setErrors({ beforeStart: true }); this.rejectBooking('End time must be after start time. Your request has not been sent.'); return; }
    if (this.offering.capacity && Number(value.guestsCount) > this.offering.capacity) { this.bookingForm.controls.guestsCount.setErrors({ capacity: true }); this.rejectBooking('The guest count exceeds capacity. Your request has not been sent.'); return; }
    const specificRequirements = this.offering.kind === 'catering'
      ? [value.menuSelection && `Menu choice: ${value.menuSelection}`, value.servingStyle && `Serving style: ${value.servingStyle}`, value.dietaryRequirements && `Dietary requirements: ${value.dietaryRequirements}`, value.cateringVegetarian && 'Vegetarian options requested', value.cateringKidsMeals && 'Children’s mini meals requested', value.cateringLiveStation && 'Live carving/cooking station requested', value.cateringUniformedStaff && 'Uniformed staff with service manager requested', value.cateringArabicCoffee && 'Arabic coffee and traditional hospitality station add-on (+150 JOD)', value.cateringMocktailBar && 'Live mocktail and juice bar add-on (+200 JOD)'].filter(Boolean).join('\n')
      : this.offering.kind === 'venue' && value.venueLayout ? `Preferred seating/layout: ${value.venueLayout}` : '';
    const serviceBookingNotes = this.offering.kind === 'service'
      ? [value.setupAccessTime && `Setup access time: ${value.setupAccessTime}`, value.onSiteInspection && 'Requested an on-site inspection (+45 JOD estimate)', value.extraFloralPillars && 'Requested extra floral pillars (+150 JOD estimate)'].filter(Boolean).join('\n')
      : '';
    const venueBookingNotes = this.offering.kind === 'venue'
      ? [`Audio system: ${value.venueAudio ? 'requested' : 'not requested'}`, `Stage and backdrop rigging: ${value.venueStageRigging ? 'requested' : 'not requested'}`, `Bridal suite: ${value.venueBridalSuite ? 'requested' : 'not requested'}`, `LED display screens: ${value.venueLedScreens ? 'requested (+250 JOD estimate)' : 'not requested'}`, `Catering: ${value.venueCateringChoice}`, value.setupAccessTime && `Setup access time: ${value.setupAccessTime}`].filter(Boolean).join('\n')
      : '';
    const additionalPrice = this.offering.kind === 'venue' ? this.venueBookingExtraCost : this.bookingAddOnTotal;
    const payload: CreateBookingInput = {
      offeringId: this.offering.id, eventDate: value.eventDate!, startTime: value.startTime!, endTime: value.endTime!,
      eventType: value.eventType!, guestsCount: Number(value.guestsCount),
      location: { city: this.offering.city, area: value.location! }, packageId: value.packageId || this.offering.packages[0]?.id, expectedTotal: this.getPackageTotal(this.offering) + additionalPrice,
      additionalPrice,
      eventId: value.eventId || null,
      specialRequirements: [value.specialRequirements, specificRequirements, serviceBookingNotes, venueBookingNotes].filter(Boolean).join('\n\n'),
    };
    this.working.set(true);
    try {
      this.bookingSuccess = await this.data.createBooking(payload, this.profileUserId);
      this.activeBookingServiceIds.update(ids => ids.includes(this.offering!.id) ? ids : [...ids, this.offering!.id]);
      await this.refresh();
      this.view = 'booking';
      this.bookingForm.reset({ guestsCount: 50 });
      this.showToast('Your booking request was saved.');
    } catch (error) { this.bookingError.set(error instanceof Error ? error.message : 'Could not send the booking request. Please try again.'); } finally { this.working.set(false); }
  }

  startCreateOffering(): void {
    this.editingOfferingId = undefined;
    this.offeringForm.reset({ kind: 'service', priceUnit: 'event', priceFrom: 0, packagePriceUnit: 'event' });
    this.isOfferingFormOpen.set(true);
  }

  startEditOffering(item: Offering): void {
    this.editingOfferingId = item.id;
    const primaryPackage = item.packages[0];
    this.offeringForm.patchValue({ kind: item.kind, title: item.title, subtitle: item.subtitle, description: item.description, categoryId: item.categoryId, city: item.city, area: item.area, imageUrls: item.images.join('\n'), priceFrom: item.priceFrom, priceUnit: item.priceUnit, capacity: item.capacity ?? null, minimumGuests: item.minimumGuests ?? null, packageName: primaryPackage?.name ?? '', packageDescription: primaryPackage?.description ?? '', packagePrice: primaryPackage?.price ?? null, packagePriceUnit: primaryPackage?.priceUnit ?? 'event', packageIncludes: primaryPackage?.includes.join(', ') ?? '' });
    this.isOfferingFormOpen.set(true);
  }

  async saveOffering(): Promise<void> {
    this.offeringForm.markAllAsTouched();
    if (this.offeringForm.invalid) return;
    const value = this.offeringForm.getRawValue();
    const previous = this.editingOfferingId ? this.offerings().find((item) => item.id === this.editingOfferingId) : undefined;
    if (!this.profileCompanyId) { this.showToast('Your approved service-provider company is required before publishing an offer.'); return; }
    const selectedCategory = this.activeCategories().find((category) => category.id === value.categoryId);
    if (!selectedCategory) { this.showToast('Choose an active category from the team categories API.'); return; }
    const packageName = value.packageName?.trim();
    const packages = packageName ? [{ id: previous?.packages[0]?.id ?? crypto.randomUUID(), name: packageName, description: value.packageDescription?.trim() || packageName, price: Number(value.packagePrice || value.priceFrom), priceUnit: value.packagePriceUnit ?? value.priceUnit!, minimumGuests: value.minimumGuests ? Number(value.minimumGuests) : undefined, includes: (value.packageIncludes ?? '').split(/[،,]/).map((item) => item.trim()).filter(Boolean) }, ...(previous?.packages.slice(1) ?? [])] : (previous?.packages ?? []);
    const input: CreateOfferingInput = {
      ...(previous ?? {} as Offering), kind: value.kind!, title: value.title!, subtitle: value.subtitle!, description: value.description!,
      category: selectedCategory.name, categoryId: selectedCategory.id, companyId: this.profileCompanyId, companyName: this.profileCompanyName() || this.profileCompanyId,
      city: value.city!, governorate: previous?.governorate ?? value.city!, area: value.area!, priceFrom: Number(value.priceFrom), priceUnit: value.priceUnit!,
      capacity: value.kind === 'venue' && value.capacity ? Number(value.capacity) : undefined,
      minimumGuests: value.kind === 'catering' && value.minimumGuests ? Number(value.minimumGuests) : undefined,
      duration: previous?.duration, amenities: previous?.amenities ?? [],
      images: (value.imageUrls ?? '').split(/\r?\n/).map((url) => url.trim()).filter(Boolean),
      packages, featured: previous?.featured ?? false, active: true, id: previous?.id,
    };
    try {
      await this.data.saveOffering(input);
      this.isOfferingFormOpen.set(false);
      await this.refresh();
      this.showToast('The service was saved to the API.');
    } catch (error) { this.showToast(error instanceof Error ? error.message : 'Could not save the service.'); }
  }

  async deleteOffering(item: Offering): Promise<void> {
    if (!(await this.confirmation.confirm({ title: `Delete “${item.title}”?`, message: 'This listing will be removed from the services API.', confirmLabel: 'Delete', tone: 'danger' }))) return;
    try { await this.data.removeOffering(item.id); await this.refresh(); }
    catch (error) { this.showToast(error instanceof Error ? error.message : 'Could not delete the service.'); }
  }

  async updateBooking(booking: Booking, status: BookingStatus): Promise<void> {
    if (this.working()) return;
    if (!this.profileUserId) { this.showToast('Updating bookings requires your users.id from the shared account API.'); return; }
    this.working.set(true);
    try {
      const saved = await this.data.updateBookingStatus(booking.id, { status }, this.profileUserId);
      if (!saved) { this.showToast('This request cannot move to that status from its current state.'); return; }
      await this.refresh();
      this.showToast('Booking status updated.');
    } catch (error) { this.showToast(error instanceof Error ? error.message : 'Could not update booking status.'); } finally { this.working.set(false);  }
  }

  async suggestPackage(): Promise<void> {
    try { this.packageSuggestion = await this.data.getSuggestedPackage(this.packageGuests); }
    catch (error) { this.showToast(error instanceof Error ? error.message : 'Could not load services.'); }
  }

  packagePrice(item: Offering): number { return item.priceUnit === 'person' ? item.priceFrom * this.packageGuests : item.priceFrom; }
  priceUnitLabel(unit: Offering['priceUnit']): string { return { event: 'event', person: 'person', hour: 'hour', day: 'day' }[unit]; }
  statusLabel(status: BookingStatus): string { return { pending: 'Awaiting response', confirmed: 'Confirmed', 'in-progress': 'In Progress', rejected: 'Declined', completed: 'Completed', cancelled: 'Cancelled' }[status]; }
  kindLabel(kind: OfferingKind | 'package'): string { return { service: 'Service', venue: 'Venue', catering: 'Catering', package: 'Package' }[kind]; }
  getPackageTotal(item: Offering): number {
    const selected = item.packages.find((pack) => pack.id === this.bookingForm.controls.packageId.value) ?? item.packages[0];
    if (item.kind === 'catering' && item.packages.length && !this.bookingForm.controls.packageId.value) return 0;
    const unit = selected?.priceUnit ?? item.priceUnit;
    const price = selected?.price ?? item.priceFrom;
    const guests = Number(this.bookingForm.controls.guestsCount.value || 0);
    const duration = this.durationHours(this.bookingForm.controls.startTime.value, this.bookingForm.controls.endTime.value);
    return price * (unit === 'person' ? guests : unit === 'hour' ? duration : 1);
  }
  get bookingSelectedPackage(): Offering['packages'][number] | undefined {
    const selectedId = this.bookingForm.controls.packageId.value;
    if (this.offering?.kind === 'catering' && this.offering.packages.length && !selectedId) return undefined;
    return this.offering?.packages.find((pack) => pack.id === selectedId) ?? this.offering?.packages[0];
  }
  private syncBookingPackageValidation(item?: Offering): void {
    const packageControl = this.bookingForm.controls.packageId;
    if (this.view === 'booking' && item?.kind === 'catering' && item.packages.length) {
      packageControl.setValidators(Validators.required);
    } else {
      packageControl.clearValidators();
    }
    packageControl.updateValueAndValidity({ emitEvent: false });
  }
  get bookingAddOnTotal(): number { return (this.bookingForm.controls.onSiteInspection.value ? 45 : 0) + (this.bookingForm.controls.extraFloralPillars.value ? 150 : 0) + (this.bookingForm.controls.cateringArabicCoffee.value ? 150 : 0) + (this.bookingForm.controls.cateringMocktailBar.value ? 200 : 0); }
  get bookingDeposit(): number { return this.offering?.kind === 'service' ? Math.round((this.getPackageTotal(this.offering) + this.bookingAddOnTotal) * .15) : 0; }
  get bookingEstimatedTotal(): number { return this.offering ? this.getPackageTotal(this.offering) + this.bookingAddOnTotal : 0; }
  get bookingCapacityFits(): boolean { return this.offering?.kind !== 'venue' || !this.offering.capacity || Number(this.bookingForm.controls.guestsCount.value || 0) <= this.offering.capacity; }
  get venueBookingExtraCost(): number { return this.bookingForm.controls.venueLedScreens.value ? 250 : 0; }
  get venueBookingTotal(): number { return this.offering ? this.getPackageTotal(this.offering) + this.venueBookingExtraCost : 0; }
  get venueBookingDeposit(): number { return Math.round(this.venueBookingTotal * .15); }
  get cateringBookingTotal(): number { return this.offering?.kind === 'catering' ? this.getPackageTotal(this.offering) + this.bookingAddOnTotal : 0; }
  get cateringBookingDeposit(): number { return Math.round(this.cateringBookingTotal * .15); }
  get cateringBookingMinimumMet(): boolean { return !this.offering?.minimumGuests || Number(this.bookingForm.controls.guestsCount.value ?? 0) >= this.offering.minimumGuests; }
  get cateringBookingDateSelected(): boolean { const date=this.bookingForm.controls.eventDate.value; return Boolean(date && date >= this.today && !this.bookingForm.controls.eventDate.invalid); }
  get venueDateSelected(): boolean { const date=this.bookingForm.controls.eventDate.value; return Boolean(date && date >= this.today && !this.bookingForm.controls.eventDate.invalid); }
  private durationHours(start?: string | null, end?: string | null): number {
    if (!start || !end) return 1;
    const [startHour, startMinute] = start.split(':').map(Number);
    const [endHour, endMinute] = end.split(':').map(Number);
    return Math.max(1, (endHour * 60 + endMinute - startHour * 60 - startMinute) / 60);
  }
  setStatusFilter(filter: string): void { this.activeFilter = filter; }
  clearFilters(): void { this.search = ''; this.selectedArea = ''; this.categoryFilter = ''; this.activeFilter = 'All'; }
  showToast(message: string): void {
    this.toast.set(message);

    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(''), 4800);
  }
}

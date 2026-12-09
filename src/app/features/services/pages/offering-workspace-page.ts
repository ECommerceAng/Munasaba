import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Component, inject, OnDestroy, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { Booking, BookingStatus, CreateBookingInput } from '../data-access/booking.model';
import { DEMO_SELLER_COMPANY_ID, MemberFiveDataService } from '../data-access/member-five-data.service';
import { CreateOfferingInput, Offering, OfferingKind } from '../data-access/offering.model';

type WorkspaceView = 'listing' | 'details' | 'booking' | 'my-bookings' | 'manage' | 'manage-bookings';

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
  sort = 'featured';
  activeFilter = 'All';
  toast = '';
  isBookingOpen = false;
  isOfferingFormOpen = false;
  editingOfferingId?: string;
  packageSuggestion?: { title: string; items: Offering[]; estimatedTotal: number };
  packageGuests = 100;
  bookingSuccess?: Booking;
  readonly filters = ['All', 'Top rated', 'Lowest price'];
  readonly areas = ['All locations', 'Amman', 'Zarqa', 'Irbid'];
  readonly today = new Date().toISOString().slice(0, 10);
  private readonly fb = inject(FormBuilder);
  private routeSubscription?: Subscription;
  private paramsSubscription?: Subscription;
  private toastTimer?: ReturnType<typeof setTimeout>;

  readonly bookingForm = this.fb.group({
    eventDate: ['', Validators.required], eventTime: ['', Validators.required], eventType: ['', [Validators.required, Validators.minLength(3)]],
    guestCount: [50, [Validators.required, Validators.min(1)]], location: ['', [Validators.required, Validators.minLength(4)]],
    packageId: [''], customerName: ['', [Validators.required, Validators.minLength(3)]],
    customerEmail: ['', [Validators.required, Validators.email]], phone: ['', [Validators.required, Validators.pattern(/^[0-9+\s-]{8,18}$/)]],
    notes: [''],
  });

  readonly offeringForm = this.fb.group({
    kind: ['service' as OfferingKind, Validators.required], title: ['', [Validators.required, Validators.minLength(4)]],
    subtitle: ['', Validators.required], description: ['', [Validators.required, Validators.minLength(20)]],
    category: ['', Validators.required], companyName: ['', Validators.required], city: ['Amman', Validators.required],
    area: ['', Validators.required], priceFrom: [0, [Validators.required, Validators.min(1)]],
    priceUnit: ['event' as 'event' | 'person', Validators.required], capacity: [null as number | null],
    minimumGuests: [null as number | null], packageName: [''], packageDescription: [''],
    packagePrice: [null as number | null], packagePriceUnit: ['event' as 'event' | 'person'], packageIncludes: [''],
  });

  constructor(private readonly route: ActivatedRoute, private readonly router: Router, readonly data: MemberFiveDataService) {}

  ngOnInit(): void {
    this.routeSubscription = this.route.data.subscribe((data) => {
      this.kind = (data['kind'] as OfferingKind | undefined) ?? 'service';
      this.view = (data['view'] as WorkspaceView | undefined) ?? 'listing';
      this.refresh();
    });
    this.paramsSubscription = this.route.paramMap.subscribe((params) => {
      const id = params.get('id');
      this.bookingSuccess = undefined;
      if (id && (this.view === 'details' || this.view === 'booking')) this.offering = this.data.getOffering(id);
    });
  }

  ngOnDestroy(): void {
    this.routeSubscription?.unsubscribe();
    this.paramsSubscription?.unsubscribe();
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  get pageTitle(): string {
    const titles: Record<OfferingKind, string> = { service: 'Event services', venue: 'Venues & spaces', catering: 'Catering' };
    return this.view === 'manage' ? 'Manage offers' : this.view === 'manage-bookings' ? 'Booking requests' : this.view === 'my-bookings' ? 'My bookings' : titles[this.kind];
  }

  get filteredOfferings(): Offering[] {
    let items = this.view === 'manage' ? this.data.getManageableOfferings() : this.data.getOfferings(this.kind);
    const term = this.search.trim().toLowerCase();
    if (term) items = items.filter((item) => `${item.title} ${item.companyName} ${item.category} ${item.area}`.toLowerCase().includes(term));
    if (this.selectedArea) items = items.filter((item) => item.city === this.selectedArea);
    if (this.categoryFilter) items = items.filter((item) => item.category === this.categoryFilter);
    if (this.activeFilter === 'Top rated') items = [...items].sort((a, b) => b.rating - a.rating);
    else if (this.activeFilter === 'Lowest price') items = [...items].sort((a, b) => a.priceFrom - b.priceFrom);
    else items = [...items].sort((a, b) => Number(b.featured) - Number(a.featured));
    return items;
  }

  get currencyLabel(): string { return 'JOD'; }

  get categories(): string[] { return [...new Set(this.offerings.map((offering) => offering.category))]; }

  refresh(): void {
    this.offerings = this.data.getOfferings(this.kind);
    if (this.view === 'manage') this.offerings = this.data.getManageableOfferings();
    this.bookings = this.view === 'my-bookings' ? this.data.getMyBookings() : this.data.getSellerBookings();
  }

  openDetails(item: Offering): void { void this.router.navigate([this.basePath, item.id]); }
  openBooking(item: Offering): void { void this.router.navigate([this.basePath, item.id, 'book']); }
  get basePath(): string { return this.kind === 'venue' ? '/venues' : this.kind === 'catering' ? '/catering' : '/services'; }

  submitBooking(): void {
    this.bookingForm.markAllAsTouched();
    if (this.bookingForm.invalid || !this.offering) return;
    const value = this.bookingForm.getRawValue();
    if (value.eventDate && value.eventDate < this.today) { this.bookingForm.controls.eventDate.setErrors({ pastDate: true }); return; }
    if (!Number.isInteger(Number(value.guestCount))) { this.bookingForm.controls.guestCount.setErrors({ integer: true }); return; }
    if (this.offering.capacity && Number(value.guestCount) > this.offering.capacity) { this.bookingForm.controls.guestCount.setErrors({ capacity: true }); return; }
    const payload: CreateBookingInput = {
      offeringId: this.offering.id, eventDate: value.eventDate!, eventTime: value.eventTime!, eventType: value.eventType!, guestCount: Number(value.guestCount),
      location: value.location!, packageId: value.packageId || undefined, customerName: value.customerName!,
      customerEmail: value.customerEmail!, phone: value.phone!, notes: value.notes ?? '',
    };
    try {
      this.bookingSuccess = this.data.createBooking(payload);
      this.refresh();
      this.view = 'booking';
      this.bookingForm.reset({ guestCount: 50 });
    this.showToast('Your request was sent. Track the provider response in My bookings.');
    } catch (error) { this.showToast(error instanceof Error ? error.message : 'Could not send your request.'); }
  }

  startCreateOffering(): void {
    this.editingOfferingId = undefined;
    this.offeringForm.reset({ kind: 'service', city: 'Amman', area: 'Amman', companyName: 'Citrus Events', priceUnit: 'event', priceFrom: 0, packagePriceUnit: 'event' });
    this.isOfferingFormOpen = true;
  }

  startEditOffering(item: Offering): void {
    this.editingOfferingId = item.id;
    const primaryPackage = item.packages[0];
    this.offeringForm.patchValue({ kind: item.kind, title: item.title, subtitle: item.subtitle, description: item.description, category: item.category, companyName: item.companyName, city: item.city, area: item.area, priceFrom: item.priceFrom, priceUnit: item.priceUnit, capacity: item.capacity ?? null, minimumGuests: item.minimumGuests ?? null, packageName: primaryPackage?.name ?? '', packageDescription: primaryPackage?.description ?? '', packagePrice: primaryPackage?.price ?? null, packagePriceUnit: primaryPackage?.priceUnit ?? 'event', packageIncludes: primaryPackage?.includes.join(', ') ?? '' });
    this.isOfferingFormOpen = true;
  }

  saveOffering(): void {
    this.offeringForm.markAllAsTouched();
    if (this.offeringForm.invalid) return;
    const value = this.offeringForm.getRawValue();
    const previous = this.editingOfferingId ? this.data.getOffering(this.editingOfferingId) : undefined;
    const packageName = value.packageName?.trim();
    const packages = packageName ? [{ id: previous?.packages[0]?.id ?? `package-${Date.now()}`, name: packageName, description: value.packageDescription?.trim() || packageName, price: Number(value.packagePrice || value.priceFrom), priceUnit: value.packagePriceUnit ?? value.priceUnit!, minimumGuests: value.minimumGuests ? Number(value.minimumGuests) : undefined, includes: (value.packageIncludes ?? '').split(/[،,]/).map((item) => item.trim()).filter(Boolean) }, ...(previous?.packages.slice(1) ?? [])] : (previous?.packages ?? []);
    const input: CreateOfferingInput = {
      ...(previous ?? {} as Offering), kind: value.kind!, title: value.title!, subtitle: value.subtitle!, description: value.description!, category: value.category!,
      companyId: previous?.companyId ?? DEMO_SELLER_COMPANY_ID, companyName: value.companyName!, city: value.city!, area: value.area!, priceFrom: Number(value.priceFrom),
      priceUnit: value.priceUnit!, capacity: value.capacity ? Number(value.capacity) : undefined, minimumGuests: value.minimumGuests ? Number(value.minimumGuests) : undefined,
      duration: previous?.duration ?? 'As agreed with provider', amenities: previous?.amenities ?? [], images: previous?.images ?? [this.defaultImage(value.kind!)], packages, featured: previous?.featured ?? false, active: true,
      id: previous?.id,
    };
    this.data.saveOffering(input);
    this.isOfferingFormOpen = false;
    this.refresh();
    this.showToast('Offer saved in this browser.');
  }

  deleteOffering(item: Offering): void {
    if (!window.confirm(`Delete “${item.title}” from the demo listings?`)) return;
    this.data.removeOffering(item.id);
    this.refresh();
  }

  updateBooking(booking: Booking, status: BookingStatus): void {
    const saved = this.data.updateBookingStatus(booking.id, { status });
    if (!saved) { this.showToast('This request cannot move to that status from its current state.'); return; }
    this.refresh();
    this.showToast('Booking status updated.');
  }

  suggestPackage(): void { this.packageSuggestion = this.data.getSuggestedPackage(this.packageGuests); }

  packagePrice(item: Offering): number { return item.priceUnit === 'person' ? item.priceFrom * this.packageGuests : item.priceFrom; }

  private defaultImage(kind: OfferingKind): string {
    const images: Record<OfferingKind, string> = {
      service: 'https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=1100&q=82',
      venue: 'https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=1100&q=82',
      catering: 'https://images.unsplash.com/photo-1555244162-803834f70033?auto=format&fit=crop&w=1100&q=82',
    };
    return images[kind];
  }

  statusLabel(status: BookingStatus): string {
    return { requested: 'Awaiting response', accepted: 'Accepted', rejected: 'Declined', completed: 'Completed' }[status];
  }

  kindLabel(kind: OfferingKind): string { return { service: 'Service', venue: 'Venue', catering: 'Catering' }[kind]; }

  getPackageTotal(item: Offering): number {
    const selected = item.packages.find((pack) => pack.id === this.bookingForm.controls.packageId.value) ?? item.packages[0];
    return selected ? selected.price * (selected.priceUnit === 'person' ? Number(this.bookingForm.controls.guestCount.value || 0) : 1) : item.priceFrom * (item.priceUnit === 'person' ? Number(this.bookingForm.controls.guestCount.value || 0) : 1);
  }

  setStatusFilter(filter: string): void { this.activeFilter = filter; }
  showToast(message: string): void {
    this.toast = message;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast = '', 3600);
  }
}

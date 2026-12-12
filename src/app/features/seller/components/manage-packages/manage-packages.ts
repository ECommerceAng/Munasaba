import { Component, inject, OnInit, signal } from '@angular/core';
import { PackagesApiService } from '@core/api/packages-api.service';
import {
  PackageBuilderService,
  PackageBuilderProposal,
} from '../../data-access/package-builder.service';
import { readEquipmentPhoto } from '../../../ai/data-access/equipment-photo';
import { ConfirmationService } from '@shared/components/confirmation-dialog/confirmation.service';
interface PackageDraftSummary {
  serviceId: string;
  id: string;
  name: string;
  description: string;
  price: number;
  eventDate: string;
  equipment: boolean;
  images: string[];
  eventType: string;
  guests: number;
  components: string[];
  createdAt: string;
}
@Component({
  selector: 'app-manage-packages',
  standalone: false,
  templateUrl: './manage-packages.html',
  styleUrls: ['./manage-packages.css', './package-builder-layout.css'],
})
export class ManagePackages implements OnInit {
  private api = inject(PackagesApiService);
  private builder = inject(PackageBuilderService);
  private confirmation = inject(ConfirmationService);
  context = signal<Awaited<ReturnType<PackagesApiService['owned']>> | null>(null);
  readonly error = signal('');
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly generating = signal(false);
  readonly proposal = signal<PackageBuilderProposal | null>(null);
  readonly manualMode = signal(false);
  readonly aiError = signal('');
  aiRequest = '';
  aiGuests = 100;
  aiEventType = 'Wedding / Reception';
  readonly today = new Date().toLocaleDateString('en-CA');
  aiDate = this.today;
  aiBudget: number | null = null;
  name = '';
  description = '';
  serviceId = '';
  editDraftId = '';
  serviceSelections: Record<string, boolean> = {};
  servicePrices: Record<string, number> = {};
  productPrices: Record<string, number> = {};
  price: number | null = null;
  quantities: Record<string, number> = {};
  packageImages: string[] = [];
  imageSelectionCustomized = false;
  readonly coverError = signal('');
  readonly reviewingDraft = signal<PackageDraftSummary | null>(null);
  async ngOnInit() {
    await this.load();
  }
  async load() {
    try {
      this.context.set(await this.api.owned());
      for (const service of this.context()?.services ?? [])
        this.servicePrices[service.id] ??= Number(service.price || 0);
      for (const product of this.context()?.products ?? [])
        this.productPrices[product.id!] ??= Number(product.offerType === 'sale' ? product.salePrice : product.dailyRentalPrice);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not load packages.');
    } finally {
      this.loading.set(false);
    }
  }
  async save() {
    if (this.busy() || this.generating()) return;
    if (this.aiBudget !== null && this.estimatedTotal > Number(this.aiBudget)) {
      this.error.set('The package total exceeds the budget. Adjust the items or budget before saving.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const ownedServices = this.context()?.services ?? [];
      const serviceItems = ownedServices
        .filter(
          (service) =>
            this.serviceSelections[service.id] &&
            service.status === 'active' &&
            ['service', 'venue', 'catering'].includes(service.type),
        )
        .map((service) => ({
          serviceId: service.id,
          name: service.name,
          type: service.type,
          price: Number(this.servicePrices[service.id] ?? service.price ?? 0),
          pricingType: service.pricingType,
        }));
      const equipmentItems = Object.entries(this.quantities)
          .filter(([, q]) => q > 0)
          .map(([productId, quantity]) => {
            const product = this.context()?.products.find(item => item.id === productId);
            return { productId, quantity, unitPrice: Number(this.productPrices[productId] || 0), name: product?.name || '', offerType: product?.offerType || 'rent' };
          });
      if (this.editDraftId) {
        await this.api.updateEquipmentDraft(this.editDraftId, this.name, this.description, equipmentItems, this.aiDate, serviceItems, this.estimatedTotal, this.aiEventType, Number(this.aiGuests), this.packageImagesForSave);
      } else await this.api.saveEquipment(
        this.name,
        this.description,
        equipmentItems,
        this.aiDate,
        serviceItems,
        this.estimatedTotal,
        this.aiEventType,
        Number(this.aiGuests),
        this.packageImagesForSave,
      );
      this.name = this.description = '';
      this.price = null;
      this.quantities = {};
      this.serviceSelections = {};
      this.servicePrices = {};
      this.productPrices = {};
      this.editDraftId = '';
      this.packageImages = [];
      this.imageSelectionCustomized = false;
      this.proposal.set(null);
      await this.load();
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not save package.');
    } finally {
      this.busy.set(false);
    }
  }
  async buildPackage() {
    if (this.generating() || this.busy()) return;
    this.generating.set(true);
    this.aiError.set('');
    try {
      const result = await this.builder.generate(
        this.aiRequest,
        Number(this.aiGuests),
        this.aiDate,
        this.aiBudget === null ? null : Number(this.aiBudget),
        this.aiEventType,
      );
      this.editDraftId = '';
      this.proposal.set(result);
      this.manualMode.set(false);
      this.name = result.name;
      this.description = result.description;
      this.serviceSelections = Object.fromEntries(
        result.services.map((service) => [service.serviceId, true]),
      );
      this.servicePrices = Object.fromEntries(result.services.map((service) => [service.serviceId, service.price]));
      this.quantities = Object.fromEntries(
        result.items.map((item) => [item.productId, item.quantity]),
      );
      this.productPrices = Object.fromEntries(result.items.map((item) => [item.productId, item.unitPrice]));
      this.packageImages = [];
      this.imageSelectionCustomized = false;
    } catch (e) {
      this.aiError.set(e instanceof Error ? e.message : 'Could not build a package suggestion.');
    } finally {
      this.generating.set(false);
    }
  }
  clearProposal(): void {
    this.proposal.set(null);
    this.aiError.set('');
  }
  startManual(): void {
    this.manualMode.set(true);
    this.proposal.set(null);
    this.name = '';
    this.description = '';
    this.serviceSelections = {};
    this.quantities = {};
    this.editDraftId = '';
    this.packageImages = [];
    this.imageSelectionCustomized = false;
    this.coverError.set('');
  }
  get drafts(): PackageDraftSummary[] {
    const services = this.context()?.services ?? [];
    return services.flatMap<{
      serviceId: string;
      id: string;
      name: string;
      description: string;
      price: number;
      eventDate: string;
      equipment: boolean;
      images: string[];
      eventType: string;
      guests: number;
      components: string[];
      createdAt: string;
    }>((service) => {
      if (
        service.type === 'package' &&
        service.status === 'draft' &&
        !service.serviceDetails?.['archivedAt']
      )
        return [
          {
            serviceId: service.id,
            id: service.id,
            name: service.name,
            description: service.description,
            price: this.packagePrice(service),
            eventDate: String(service.serviceDetails?.['packageEventDate'] || ''),
            equipment: true,
            images: (service.images || []).filter(Boolean).slice(0, 6),
            eventType: String(service.serviceDetails?.['packageEventType'] || 'Event'),
            guests: Number(service.serviceDetails?.['packageGuests'] || 0),
            components: this.packageComponents(service.id),
            createdAt: String(service.createdAt || ''),
          },
        ];
      const values = Array.isArray(service.serviceDetails?.['packageBuilderDrafts'])
        ? (service.serviceDetails['packageBuilderDrafts'] as Record<string, unknown>[])
        : [];
      return values.map((draft) => ({
        serviceId: service.id,
        id: String(draft['id']),
        name: String(draft['name'] || ''),
        description: String(draft['description'] || ''),
        price: Number(draft['price'] || 0),
        eventDate: String(draft['eventDate'] || ''),
        equipment: false,
        images: [],
        eventType: String(draft['eventType'] || 'Event'),
        guests: Number(draft['guests'] || 0),
        components: [],
        createdAt: String(draft['createdAt'] || service.createdAt || ''),
      }));
    }).sort((a, b) => this.timestamp(b.createdAt) - this.timestamp(a.createdAt));
  }
  servicesNewest<T extends { createdAt?: string }>(services: T[]): T[] {
    return [...services].sort((a, b) => this.timestamp(b.createdAt) - this.timestamp(a.createdAt));
  }
  private timestamp(value?: string): number {
    const time = Date.parse(value || '');
    return Number.isFinite(time) ? time : 0;
  }
  publishedPackagesCount(context = this.context()): number {
    return (context?.services ?? []).reduce((count, service) =>
      count + (service.status === 'active' && service.type === 'package' ? 1 : 0) +
      (service.status === 'active' ? (service.packages?.length ?? 0) : 0), 0);
  }
  get selectedItemCount(): number {
    return Object.values(this.quantities).filter((quantity) => Number(quantity) > 0).length +
      Object.values(this.serviceSelections).filter(Boolean).length;
  }
  get activePackageComponents() {
    return (this.context()?.services ?? []).filter(
      (service) => service.status === 'active' && ['service', 'venue', 'catering'].includes(service.type),
    ).sort((a, b) => this.timestamp(b.createdAt) - this.timestamp(a.createdAt));
  }
  get venueCapacityInsight(): { status: 'match' | 'missing' | 'none'; title: string; detail: string } {
    const venues = (this.context()?.services ?? []).filter(service => service.type === 'venue' && service.status === 'active');
    const guests = Math.max(1, Number(this.aiGuests) || 1);
    if (!venues.length) return {
      status: 'none',
      title: 'No active venue is listed yet.',
      detail: 'The AI can use your services and catering, but needs an active venue listing to add a hall.',
    };

    const fits = venues
      .filter(venue => Number(venue.capacity) >= guests)
      .sort((a, b) => {
        // A venue that seats just above the guest count is the closest fit.
        if (!a.capacity) return 1;
        if (!b.capacity) return -1;
        return a.capacity - b.capacity || a.price - b.price;
      });
    if (fits.length) {
      const closest = fits[0];
      const capacity = closest.capacity ? `${closest.capacity} guests` : 'capacity not listed';
      const more = fits.length > 1 ? ` ${fits.length} venues fit your guest count.` : '';
      return {
        status: 'match',
        title: `For ${guests} guests, the closest fit is ${closest.name} (${capacity}).`,
        detail: `The AI will compare venues that hold at least ${guests} guests and prioritize the closest capacity.${more}`,
      };
    }

    const unknownCapacity = venues.filter(venue => !Number(venue.capacity));
    if (unknownCapacity.length) return {
      status: 'missing',
      title: `I can’t confirm a venue for ${guests} guests yet.`,
      detail: `${unknownCapacity.map(venue => venue.name).join(', ')} ${unknownCapacity.length === 1 ? 'has' : 'have'} no capacity listed. Add the real capacity so the AI can check whether it fits.`,
    };

    const closest = venues
      .filter(venue => Number(venue.capacity) > 0)
      .sort((a, b) => Number(b.capacity) - Number(a.capacity) || a.price - b.price)[0];
    return {
      status: 'missing',
      title: `No listed venue currently fits ${guests} guests.`,
      detail: closest
        ? `Closest listing: ${closest.name} holds ${closest.capacity} (${guests - closest.capacity!} short). Add or activate a venue with capacity of ${guests} or more; the AI will then choose the closest fit.`
        : 'Your venue capacities are not listed. Add the actual capacity to a venue so the AI can check the guest count.',
    };
  }
  get estimatedTotal(): number {
    const services = (this.context()?.services ?? []).reduce((sum, service) =>
      sum + (this.serviceSelections[service.id] ? this.serviceEstimate(service) : 0), 0);
    const products = (this.context()?.products ?? []).reduce((sum, product) => {
      const quantity = Math.max(0, Number(this.quantities[product.id!] || 0));
      return sum + quantity * Math.max(0, Number(this.productPrices[product.id!] || 0));
    }, 0);
    return services + products;
  }
  serviceEstimate(service: { id: string; pricingType: string }): number {
    const unitPrice = Math.max(0, Number(this.servicePrices[service.id] || 0));
    return unitPrice * (service.pricingType === 'perPerson' ? Math.max(1, Number(this.aiGuests) || 1) : 1);
  }
  pricingUnitLabel(pricingType: string): string {
    return pricingType === 'perPerson' ? '/ guest' : pricingType === 'perHour' ? '/ hour' : pricingType === 'perDay' ? '/ day' : '/ event';
  }
  get coverOptions(): { id: string; name: string; source: string; url: string }[] {
    const context = this.context();
    if (!context) return [];
    const serviceImages = context.services
      .filter((service) => this.serviceSelections[service.id] && service.status === 'active')
      .flatMap((service) => (service.images || []).filter(Boolean).map((url, index) => ({
        id: `service-${service.id}-${index}`,
        name: service.name,
        source: service.type,
        url,
      })));
    const productImages = context.products
      .filter((product) => Number(this.quantities[product.id!] || 0) > 0 && !!product.imageUrl)
      .map((product) => ({
        id: `product-${product.id}`,
        name: product.name,
        source: 'Equipment',
        url: product.imageUrl,
      }));
    return [...serviceImages, ...productImages].filter(
      (option, index, all) => all.findIndex((candidate) => candidate.url === option.url) === index,
    );
  }
  get packageImagesForSave(): string[] {
    return this.imageSelectionCustomized ? [...this.packageImages] : this.coverOptions.slice(0, 1).map(option => option.url);
  }
  get availableCoverOptions(): { id: string; name: string; source: string; url: string }[] {
    return this.coverOptions.filter(option => !this.isPackageImageSelected(option.url));
  }
  async chooseCover(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    this.coverError.set('');
    if (!files.length) return;
    const current = this.packageImagesForSave;
    const availableSlots = Math.max(0, 6 - current.length);
    if (!availableSlots) {
      this.coverError.set('A package can include up to 6 photos. Remove a photo before adding more.');
      return;
    }
    try {
      const photos = await Promise.all(files.slice(0, availableSlots).map(file => readEquipmentPhoto(file)));
      this.packageImages = [...current, ...photos.filter(photo => !current.includes(photo))].slice(0, 6);
      this.imageSelectionCustomized = true;
      if (files.length > availableSlots) this.coverError.set('Only the first photos were added. A package can include up to 6 photos.');
    } catch (error) {
      this.coverError.set(error instanceof Error ? error.message : 'Could not load these photos.');
    }
  }
  addCatalogImage(url: string): void {
    this.coverError.set('');
    const current = this.packageImagesForSave;
    if (current.includes(url)) return;
    if (current.length >= 6) {
      this.coverError.set('A package can include up to 6 photos. Remove a photo before adding more.');
      return;
    }
    this.packageImages = [...current, url];
    this.imageSelectionCustomized = true;
  }
  removePackageImage(index: number): void {
    this.packageImages = this.packageImagesForSave.filter((_, imageIndex) => imageIndex !== index);
    this.imageSelectionCustomized = true;
    this.coverError.set('');
  }
  setPackageCover(index: number): void {
    const images = this.packageImagesForSave;
    if (index <= 0 || index >= images.length) return;
    this.packageImages = [images[index], ...images.filter((_, imageIndex) => imageIndex !== index)];
    this.imageSelectionCustomized = true;
  }
  isPackageImageSelected(url: string): boolean {
    return this.packageImagesForSave.includes(url);
  }
  private packagePrice(service: { serviceDetails?: Record<string, unknown> }): number {
    const values = Array.isArray(service.serviceDetails?.['equipmentItems'])
      ? (service.serviceDetails['equipmentItems'] as { productId: string; quantity: number; unitPrice?: number }[])
      : [];
    const productTotal = values.reduce((sum, item) => {
      const product = this.context()?.products.find((p) => p.id === item.productId);
      return (
        sum +
        (product
          ? Number(item.unitPrice || (product.offerType === 'sale' ? product.salePrice : product.dailyRentalPrice)) *
            item.quantity
          : 0)
      );
    }, 0);
    const guests = Math.max(1, Number(service.serviceDetails?.['packageGuests']) || 1);
    const services = Array.isArray(service.serviceDetails?.['serviceItems'])
      ? (service.serviceDetails['serviceItems'] as { price?: number; pricingType?: string }[])
      : [];
    return productTotal + services.reduce(
      (sum, item) => sum + Number(item.price || 0) * (item.pricingType === 'perPerson' ? guests : 1),
      0,
    );
  }
  packageComponents(serviceId: string): string[] {
    const service = this.context()?.services.find(item => item.id === serviceId);
    if (!service) return [];
    const includedServices = Array.isArray(service.serviceDetails?.['serviceItems'])
      ? (service.serviceDetails['serviceItems'] as { name: string; price: number; pricingType?: string }[]).map(item => {
          const unit = this.pricingUnitLabel(item.pricingType || 'fixed');
          const guests = Math.max(1, Number(service.serviceDetails?.['packageGuests']) || 1);
          const total = Number(item.price || 0) * (item.pricingType === 'perPerson' ? guests : 1);
          return `${item.name} (${Number(item.price || 0).toFixed(2)} JOD ${unit}${item.pricingType === 'perPerson' ? ` × ${guests} = ${total.toFixed(2)} JOD` : ''})`;
        })
      : [];
    const includedProducts = Array.isArray(service.serviceDetails?.['equipmentItems'])
      ? (service.serviceDetails['equipmentItems'] as { productId: string; quantity: number }[]).map(item => {
          const product = this.context()?.products.find(p => p.id === item.productId);
          return `${product?.name || 'Unavailable product'} × ${item.quantity}`;
        })
      : [];
    return [...includedServices, ...includedProducts];
  }
  packageEventSummary(serviceId: string): string {
    const details = this.context()?.services.find(item => item.id === serviceId)?.serviceDetails;
    return [String(details?.['packageEventType'] || 'Event type not set'), `${Number(details?.['packageGuests'] || 0)} guests`, String(details?.['packageEventDate'] || 'Date not set')].join(' · ');
  }
  editDraft(draft: { serviceId: string; equipment: boolean }): void {
    if (!draft.equipment) return;
    const service = this.context()?.services.find(item => item.id === draft.serviceId);
    if (!service) return;
    const serviceItems = Array.isArray(service.serviceDetails?.['serviceItems'])
      ? (service.serviceDetails['serviceItems'] as { serviceId: string; price: number }[])
      : [];
    const productItems = Array.isArray(service.serviceDetails?.['equipmentItems'])
      ? (service.serviceDetails['equipmentItems'] as { productId: string; quantity: number; unitPrice?: number }[])
      : [];
    this.editDraftId = service.id;
    this.manualMode.set(false);
    this.name = service.name;
    this.description = service.description;
    this.aiDate = String(service.serviceDetails?.['packageEventDate'] || this.today);
    this.aiEventType = String(service.serviceDetails?.['packageEventType'] || 'Wedding / Reception');
    this.aiGuests = Number(service.serviceDetails?.['packageGuests'] || 100);
    this.serviceSelections = Object.fromEntries(serviceItems.map(item => [item.serviceId, true]));
    this.servicePrices = { ...this.servicePrices, ...Object.fromEntries(serviceItems.map(item => [item.serviceId, item.price])) };
    this.quantities = Object.fromEntries(productItems.map(item => [item.productId, item.quantity]));
    this.productPrices = { ...this.productPrices, ...Object.fromEntries(productItems.map(item => [item.productId, item.unitPrice || this.productPrices[item.productId] || 0])) };
    this.packageImages = (service.images || []).filter(Boolean).slice(0, 6);
    this.imageSelectionCustomized = true;
    this.proposal.set(null);
    document.querySelector('.package-edit-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  openReview(draft: PackageDraftSummary): void {
    this.reviewingDraft.set(draft);
  }
  closeReview(): void {
    if (!this.busy()) this.reviewingDraft.set(null);
  }
  cancelEdit(): void {
    this.editDraftId = '';
    this.name = '';
    this.description = '';
    this.serviceSelections = {};
    this.quantities = {};
  }
  async publishDraft(draft: { serviceId: string; id: string; equipment: boolean }) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      if (draft.equipment) await this.api.publishEquipment(draft.serviceId);
      else await this.api.publishServiceDraft(draft.serviceId, draft.id);
      this.reviewingDraft.set(null);
      await this.load();
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not publish this reviewed package.');
      await this.load();
    } finally {
      this.busy.set(false);
    }
  }
  async discardDraft(draft: { serviceId: string; id: string; equipment: boolean }) {
    if (this.busy() || !(await this.confirmation.confirm({
      title: 'Delete this package draft?',
      message: 'This unpublished draft will be permanently removed.',
      confirmLabel: 'Delete draft',
      tone: 'danger',
    }))) return;
    this.busy.set(true);
    this.error.set('');
    try {
      if (draft.equipment) await this.api.remove(draft.serviceId, null);
      else await this.api.removeServiceDraft(draft.serviceId, draft.id);
      await this.load();
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not remove this draft.');
    } finally {
      this.busy.set(false);
    }
  }
  async remove(serviceId: string, packageId: string | null) {
    if (this.busy()) return;
    const confirmed = await this.confirmation.confirm(packageId
      ? {
          title: 'Remove this package option?',
          message: 'This option will be removed from the package. Existing bookings remain unchanged.',
          confirmLabel: 'Remove option',
          tone: 'danger',
        }
      : {
          title: 'Archive this published package?',
          message: 'Customers will no longer see this package. You can publish it again later.',
          confirmLabel: 'Archive package',
          tone: 'warning',
        });
    if (!confirmed) return;
    this.busy.set(true);
    try {
      await this.api.remove(serviceId, packageId);
      await this.load();
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not remove package.');
    } finally {
      this.busy.set(false);
    }
  }
}

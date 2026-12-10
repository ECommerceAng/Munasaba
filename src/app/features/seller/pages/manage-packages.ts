import { Component, inject, OnInit, signal } from '@angular/core';
import { PackagesApiService } from '@core/api/packages-api.service';
import {
  PackageBuilderService,
  PackageBuilderProposal,
} from '../data-access/package-builder.service';
@Component({
  selector: 'app-manage-packages',
  standalone: false,
  templateUrl: './manage-packages.html',
  styleUrl: './manage-packages.scss',
})
export class ManagePackages implements OnInit {
  private api = inject(PackagesApiService);
  private builder = inject(PackageBuilderService);
  context = signal<Awaited<ReturnType<PackagesApiService['owned']>> | null>(null);
  readonly error = signal('');
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly generating = signal(false);
  readonly proposal = signal<PackageBuilderProposal | null>(null);
  readonly manualMode = signal(false);
  readonly aiError = signal('');
  aiRequest = 'Build a birthday package for 100 guests with event photography, a suitable venue, and catering.';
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
  async ngOnInit() {
    await this.load();
  }
  async load() {
    try {
      this.context.set(await this.api.owned());
      for (const service of this.context()?.services ?? [])
        this.servicePrices[service.id] ??= Number(service.packages?.[0]?.price || service.price || 0);
      for (const product of this.context()?.products ?? [])
        this.productPrices[product.id!] ??= Number(product.offerType === 'sale' ? product.salePrice : product.dailyRentalPrice);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not load packages.');
    } finally {
      this.loading.set(false);
    }
  }
  async save() {
    if (this.busy()) return;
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
          price: Number(this.servicePrices[service.id] ?? service.packages?.[0]?.price ?? service.price ?? 0),
          pricingType: service.pricingType,
        }));
      const equipmentItems = Object.entries(this.quantities)
          .filter(([, q]) => q > 0)
          .map(([productId, quantity]) => {
            const product = this.context()?.products.find(item => item.id === productId);
            return { productId, quantity, unitPrice: Number(this.productPrices[productId] || 0), name: product?.name || '', offerType: product?.offerType || 'rent' };
          });
      if (this.editDraftId) {
        await this.api.updateEquipmentDraft(this.editDraftId, this.name, this.description, equipmentItems, this.aiDate, serviceItems, this.estimatedTotal, this.aiEventType, Number(this.aiGuests));
      } else await this.api.saveEquipment(
        this.name,
        this.description,
        equipmentItems,
        this.aiDate,
        serviceItems,
        this.estimatedTotal,
        this.aiEventType,
        Number(this.aiGuests),
      );
      this.name = this.description = '';
      this.price = null;
      this.quantities = {};
      this.serviceSelections = {};
      this.servicePrices = {};
      this.productPrices = {};
      this.editDraftId = '';
      this.proposal.set(null);
      await this.load();
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not save package.');
    } finally {
      this.busy.set(false);
    }
  }
  async buildPackage() {
    if (this.generating()) return;
    this.generating.set(true);
    this.aiError.set('');
    this.proposal.set(null);
    try {
      const result = await this.builder.generate(
        this.aiRequest,
        Number(this.aiGuests),
        this.aiDate,
        this.aiBudget === null ? null : Number(this.aiBudget),
      );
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
  }
  get drafts(): {
    serviceId: string;
    id: string;
    name: string;
    description: string;
    price: number;
    eventDate: string;
    equipment: boolean;
  }[] {
    const services = this.context()?.services ?? [];
    return services.flatMap<{
      serviceId: string;
      id: string;
      name: string;
      description: string;
      price: number;
      eventDate: string;
      equipment: boolean;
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
      }));
    });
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
  get estimatedTotal(): number {
    const services = (this.context()?.services ?? []).reduce((sum, service) =>
      sum + (this.serviceSelections[service.id] ? Math.max(0, Number(this.servicePrices[service.id] || 0)) : 0), 0);
    const products = (this.context()?.products ?? []).reduce((sum, product) => {
      const quantity = Math.max(0, Number(this.quantities[product.id!] || 0));
      return sum + quantity * Math.max(0, Number(this.productPrices[product.id!] || 0));
    }, 0);
    return services + products;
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
    const services = Array.isArray(service.serviceDetails?.['serviceItems'])
      ? (service.serviceDetails['serviceItems'] as { price?: number }[])
      : [];
    return productTotal + services.reduce((sum, item) => sum + Number(item.price || 0), 0);
  }
  packageComponents(serviceId: string): string[] {
    const service = this.context()?.services.find(item => item.id === serviceId);
    if (!service) return [];
    const includedServices = Array.isArray(service.serviceDetails?.['serviceItems'])
      ? (service.serviceDetails['serviceItems'] as { name: string; price: number }[]).map(item => `${item.name} (${Number(item.price || 0).toFixed(2)} JOD)`)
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
    this.proposal.set(null);
    document.querySelector('.package-edit-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
    if (
      !window.confirm(
        'Review the package name, included items, price, and availability. Publish it for customers now?',
      )
    )
      return;
    this.busy.set(true);
    this.error.set('');
    try {
      if (draft.equipment) await this.api.publishEquipment(draft.serviceId);
      else await this.api.publishServiceDraft(draft.serviceId, draft.id);
      await this.load();
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not publish this reviewed package.');
      await this.load();
    } finally {
      this.busy.set(false);
    }
  }
  async discardDraft(draft: { serviceId: string; id: string; equipment: boolean }) {
    if (this.busy() || !window.confirm('Remove this unpublished package draft?')) return;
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

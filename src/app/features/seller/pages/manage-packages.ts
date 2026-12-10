import { Component, inject, OnInit, signal } from '@angular/core';
import { PackagesApiService } from '@core/api/packages-api.service';
@Component({
  selector: 'app-manage-packages',
  standalone: false,
  templateUrl: './manage-packages.html',
  styleUrl: './seller-page.scss',
})
export class ManagePackages implements OnInit {
  private api = inject(PackagesApiService);
  context = signal<Awaited<ReturnType<PackagesApiService['owned']>> | null>(null);
  readonly error = signal('');
  readonly loading = signal(true);
  readonly busy = signal(false);
  name = '';
  description = '';
  serviceId = '';
  price: number | null = null;
  quantities: Record<string, number> = {};
  async ngOnInit() {
    await this.load();
  }
  async load() {
    try {
      this.context.set(await this.api.owned());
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
      if (this.context()?.actor.role === 'equipmentOwner')
        await this.api.saveEquipment(
          this.name,
          this.description,
          Object.entries(this.quantities)
            .filter(([, q]) => q > 0)
            .map(([productId, quantity]) => ({ productId, quantity })),
        );
      else await this.api.saveService(this.serviceId, this.name, Number(this.price));
      this.name = this.description = '';
      this.price = null;
      this.quantities = {};
      await this.load();
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not save package.');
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

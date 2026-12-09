import { Component, inject, OnInit, signal } from '@angular/core';
import { SupplierWorkspaceService, SupplierSnapshot, supplierRevenue } from '../../data-access/supplier-workspace.service';
import { AuthService } from '@core/auth/auth.service';

/** Seller dashboard home. Teammates add their links/cards here. */
@Component({
  selector: 'app-seller-home',
  standalone: false,
  templateUrl: './seller-home.html',
  styleUrl: '../seller-page.scss',
})
export class SellerHome implements OnInit {
  private workspace=inject(SupplierWorkspaceService);
  data=signal<SupplierSnapshot|null>(null);readonly error = signal('');readonly loading = signal(true);
  async ngOnInit(){try{this.data.set(await this.workspace.load());}catch(e){this.error.set(e instanceof Error?e.message:'Could not load dashboard.');}finally{this.loading.set(false);}}
  get revenue(){return this.data()?supplierRevenue(this.data()!):{total:0,sales:0,rentals:0,bookings:0};}
  get pending(){const d=this.data();return (d?.orders.filter(o=>o.orderStatus==='pending').length||0)+(d?.rentals.filter(r=>r.rentalStatus==='pending').length||0)+(d?.bookings.filter(b=>b.status==='pending').length||0);}

  protected readonly auth = inject(AuthService);
}

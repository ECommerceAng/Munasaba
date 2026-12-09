import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { SellerRoutingModule } from './seller-routing-module';
import { ManageProductsComponent } from './pages/manage-products/manage-products';
import { InventoryManagementComponent } from './pages/inventory-management/inventory-management';

@NgModule({
  declarations: [ManageProductsComponent, InventoryManagementComponent],
  imports: [SharedModule, SellerRoutingModule],
})
export class SellerModule {}

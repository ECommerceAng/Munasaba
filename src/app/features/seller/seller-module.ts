import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { SellerRoutingModule } from './seller-routing-module';
import { ManageOrders } from './pages/manage-orders/manage-orders';

@NgModule({
  declarations: [],
  imports: [SharedModule, SellerRoutingModule, ManageOrders],
})
export class SellerModule {}

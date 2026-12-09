import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { SellerRoutingModule } from './seller-routing-module';
import { ManageOrders } from './pages/manage-orders/manage-orders';
import { MyCompany } from './pages/my-company/my-company';
import { SellerHome } from './pages/seller-home/seller-home';

@NgModule({
  declarations: [MyCompany, SellerHome],
  imports: [SharedModule, SellerRoutingModule, ManageOrders],
})
export class SellerModule {}

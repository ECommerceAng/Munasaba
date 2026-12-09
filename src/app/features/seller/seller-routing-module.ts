import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { ManageOrders } from './pages/manage-orders/manage-orders';

const routes: Routes = [{ path: 'orders', component: ManageOrders }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class SellerRoutingModule {}

import { ShoppingToolsPage } from './pages/shopping-tools-page';
import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { customerGuard, roleGuard } from '@core/auth/auth.guard';
import { Rfqs } from './pages/rfqs/rfqs';
import { Payment } from './pages/payment/payment';
import { ManageOrders } from '../seller/pages/manage-orders/manage-orders';
import { ShopPage } from './pages/shop-page';
import { DeliveryTrackingPage } from './pages/delivery-tracking';

const routes: Routes = [
  {
    path: 'assistant',
    component: ShoppingToolsPage,
    canActivate: [customerGuard],
    data: { mode: 'shopping' },
  },
  {
    path: 'quote-analyzer',
    component: ShoppingToolsPage,
    canActivate: [customerGuard],
    data: { mode: 'analysis' },
  },
  { path: '', pathMatch: 'full', redirectTo: 'cart' },
  { path: 'delivery', component: DeliveryTrackingPage, canActivate: [customerGuard] },
  { path: 'delivery/:id', component: DeliveryTrackingPage, canActivate: [customerGuard] },
  ...['cart', 'checkout', 'confirmation', 'orders', 'quotes'].map((view) => ({
    path: view,
    component: ShopPage,
    canActivate: [customerGuard],
    data: { view },
  })),
  {
    path: 'payment/:id',
    component: ShopPage,
    canActivate: [customerGuard],
    data: { view: 'payment' },
  },
  {
    path: 'orders/:id',
    component: ShopPage,
    canActivate: [customerGuard],
    data: { view: 'detail' },
  },
  { path: 'rfqs', component: Rfqs, canActivate: [customerGuard] },
  { path: 'payment', component: Payment, canActivate: [customerGuard] },
  { path: 'manage-orders', component: ManageOrders, canActivate: [roleGuard(['equipmentOwner'])] },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class ShopRoutingModule {}

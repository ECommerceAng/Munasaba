import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { MyOrders } from './pages/my-orders/my-orders';
import { OrderDetails } from './pages/order-details/order-details';
import { Cart } from './pages/cart/cart';
import { Checkout } from './pages/checkout/checkout';
import { Payment } from './pages/payment/payment';
import { OrderConfirmation } from './pages/order-confirmation/order-confirmation';
import { Rfqs } from './pages/rfqs/rfqs';
import { ManageOrders } from '../seller/pages/manage-orders/manage-orders';

const routes: Routes = [
  { path: '', redirectTo: 'cart', pathMatch: 'full' },
  { path: 'cart', component: Cart },
  { path: 'checkout', component: Checkout },
  { path: 'payment', component: Payment },
  { path: 'confirmation', component: OrderConfirmation },
  { path: 'rfqs', component: Rfqs },
  { path: 'manage-orders', component: ManageOrders },
  { path: 'orders', component: MyOrders },
  { path: 'orders/:id', component: OrderDetails },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class ShopRoutingModule {}

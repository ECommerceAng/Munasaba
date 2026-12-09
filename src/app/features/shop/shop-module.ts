import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { ShopRoutingModule } from './shop-routing-module';
import { MyOrders } from './pages/my-orders/my-orders';
import { OrderDetails } from './pages/order-details/order-details';
import { Cart } from './pages/cart/cart';
import { Checkout } from './pages/checkout/checkout';
import { Payment } from './pages/payment/payment';
import { OrderConfirmation } from './pages/order-confirmation/order-confirmation';
import { Rfqs } from './pages/rfqs/rfqs';
import { ShopLayout } from './components/shop-layout/shop-layout';
import { PaypalButton } from './components/paypal-button/paypal-button';
import { ManageOrders } from '../seller/pages/manage-orders/manage-orders';

@NgModule({
  declarations: [MyOrders, OrderDetails, Cart, Checkout, Payment, OrderConfirmation, Rfqs],
  imports: [SharedModule, ShopRoutingModule, ShopLayout, PaypalButton, ManageOrders],
})
export class ShopModule {}

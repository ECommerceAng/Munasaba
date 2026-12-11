import { SandboxPaymentDialog } from '@shared/components/sandbox-payment-dialog';
import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { ShopRoutingModule } from './shop-routing-module';
import { MyOrders } from './pages/my-orders/my-orders';
import { OrderDetails } from './pages/order-details/order-details';
import { Cart } from './pages/cart/cart';
import { Checkout } from './pages/checkout/checkout';
import { Payment } from './pages/payment/payment';
import { OrderConfirmation } from './pages/order-confirmation/order-confirmation';
import { RfqsModule } from './rfqs-module';
import { ShopLayout } from './components/shop-layout/shop-layout';
import { PaypalButton } from './components/paypal-button/paypal-button';
import { ManageOrders } from '../seller/pages/manage-orders/manage-orders';

import { ShopPage } from './pages/shop-page';
import { DeliveryTrackingPage } from './pages/delivery-tracking';

@NgModule({
  declarations: [ShopPage, DeliveryTrackingPage, MyOrders, OrderDetails, Cart, Checkout, Payment, OrderConfirmation],
  imports: [SandboxPaymentDialog, SharedModule, RfqsModule, ShopRoutingModule, ShopLayout, PaypalButton, ManageOrders],
})
export class ShopModule {}

import { SandboxPaymentDialog } from '@shared/components/sandbox-payment-dialog';
import { RfqsModule } from '../shop/rfqs-module';
import { ManagePackages } from './pages/manage-packages';
import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { SellerRoutingModule } from './seller-routing-module';

import { ManageOrders } from './pages/manage-orders/manage-orders';

import { ManageProductsComponent } from './pages/manage-products/manage-products';
import { InventoryManagementComponent } from './pages/inventory-management/inventory-management';

import { MyCompany } from './pages/my-company/my-company';
import { SellerHome } from './pages/seller-home/seller-home';
import { SupplierWorkspace } from './pages/supplier-workspace';
import { SalesOrders } from './pages/sales-orders';
import { ProductAiTools } from './components/product-ai-tools';

@NgModule({
  declarations: [ManageProductsComponent, ProductAiTools, InventoryManagementComponent, MyCompany, SellerHome, SalesOrders, SupplierWorkspace, ManagePackages],
  imports: [SandboxPaymentDialog, RfqsModule, SharedModule, SellerRoutingModule, ManageOrders],
})
export class SellerModule {}

import { Rfqs } from '../shop/pages/rfqs/rfqs';
import { ManagePackages } from './pages/manage-packages';
import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { roleGuard } from '@core/auth/auth.guard';
import { ManageOrders } from './pages/manage-orders/manage-orders';
import { MyCompany } from './pages/my-company/my-company';
import { SellerHome } from './pages/seller-home/seller-home';
import { ManageProductsComponent } from './pages/manage-products/manage-products';
import { InventoryManagementComponent } from './pages/inventory-management/inventory-management';
import { SupplierWorkspace } from './pages/supplier-workspace';
import { SalesOrders } from './pages/sales-orders';

const routes: Routes = [
  {path:'rfqs',component:Rfqs,canActivate:[roleGuard(['equipmentOwner','serviceProvider'])]},
  {path:'packages',component:ManagePackages,canActivate:[roleGuard(['equipmentOwner','serviceProvider'])]},
  {path:'service-availability',component:SupplierWorkspace,canActivate:[roleGuard(['serviceProvider'])],data:{view:'calendar'}},
  {path:'contracts',component:SupplierWorkspace,canActivate:[roleGuard(['equipmentOwner'])],data:{view:'contracts'}},
  { path: 'quotes', component: SalesOrders, canActivate: [roleGuard(['equipmentOwner'])], data: { view: 'quotes', seller: true } },
  { path: 'orders', component: SalesOrders, canActivate: [roleGuard(['equipmentOwner'])], data: { view: 'orders', seller: true } },
  { path: 'orders/:id', component: SalesOrders, canActivate: [roleGuard(['equipmentOwner'])], data: { view: 'detail', seller: true } },
  { path: 'reports', component: SupplierWorkspace, canActivate: [roleGuard(['equipmentOwner','serviceProvider'])], data: { view: 'reports' } },
  { path: 'company', component: MyCompany, canActivate: [roleGuard(['equipmentOwner','serviceProvider'], {allowPending: true})] },
  { path: 'home', component: SellerHome, canActivate: [roleGuard(['equipmentOwner','serviceProvider'])] },
  { path: '', redirectTo: 'home', pathMatch: 'full' },
  { path: 'manage-products', component: ManageProductsComponent, canActivate: [roleGuard(['equipmentOwner'])] },
  { path: 'inventory-management', component: InventoryManagementComponent, canActivate: [roleGuard(['equipmentOwner'])] },
  { path: 'rentals', canActivate: [roleGuard(['equipmentOwner'])], loadComponent: () => import('../rentals/pages/rental-management').then(m => m.RentalManagement) },
  { path: 'availability', canActivate: [roleGuard(['equipmentOwner'])], loadComponent: () => import('../rentals/pages/rental-management').then(m => m.RentalManagement), data: { calendar: true } },
  { path: 'manage-orders', component: ManageOrders, canActivate: [roleGuard(['equipmentOwner'])] },
  { path: 'services', canActivate: [roleGuard(['serviceProvider'])], loadComponent: () => import('./pages/manage-services').then(m => m.ManageServices) },
  { path: 'manage-bookings', canActivate: [roleGuard(['serviceProvider'])], loadComponent: () => import('./pages/manage-bookings').then(m => m.ManageBookings) },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class SellerRoutingModule {}

import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AdminDashboard } from './pages/admin-dashboard';
import { ManageUsers } from './pages/manage-users';
import { ManageCompanies } from './pages/manage-companies';
import { ManageProducts } from './pages/manage-products';
import { ManageServices } from './pages/manage-services';
import { ManageCategories } from './pages/manage-categories';
import { ManageTransactions } from './pages/manage-transactions';
import { ManageBookings } from './pages/manage-bookings';
import { ReportsAnalytics } from './pages/reports-analytics';

const routes: Routes = [
  { path: 'reports', component: ReportsAnalytics, title: 'Reports & Analytics | Munasaba' },
  { path: 'service-providers', component: ManageUsers, data: { accountRole: 'serviceProvider' }, title: 'Manage service providers | Munasaba' },
  { path: 'bookings', component: ManageBookings, title: 'Manage bookings | Munasaba' },
  { path: 'transactions', component: ManageTransactions, title: 'Orders & rentals | Munasaba' },
  { path: 'categories', component: ManageCategories, title: 'Manage categories | Munasaba' },
  { path: 'services', component: ManageServices, title: 'Manage services & venues | Munasaba' },
  { path: 'products', component: ManageProducts, title: 'Manage products | Munasaba' },
  { path: 'companies', component: ManageCompanies, title: 'Manage companies | Munasaba' },
  { path: 'users', component: ManageUsers, title: 'Manage users | Munasaba' },
  { path: '', component: AdminDashboard, pathMatch: 'full', title: 'Admin dashboard | Munasaba' },
  { path: 'dashboard', redirectTo: '', pathMatch: 'full' },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class AdminRoutingModule {}

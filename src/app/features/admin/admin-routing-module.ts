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
import { ContactInbox } from './pages/contact-inbox';
import { AdminIntelligence } from './pages/admin-intelligence';
import { AdminProfile } from './pages/admin-profile';
import { AdminAssistant } from './pages/admin-assistant';

const routes: Routes = [
  { path: 'profile', component: AdminProfile, title: 'My profile | Munasaba' },
  { path: 'alerts', component: AdminIntelligence, data: { insight: 'alerts' }, title: 'Admin notifications & alerts | Munasaba' },
  { path: 'supplier-performance', component: AdminIntelligence, data: { insight: 'quality' }, title: 'Supplier performance | Munasaba' },
  { path: 'assistant', component: AdminAssistant, title: 'AI assistant | Munasaba' },
  { path: 'post-event-reports', component: AdminIntelligence, data: { insight: 'events' }, title: 'Post-event analytics | Munasaba' },
  { path: 'service-providers', component: ManageUsers, data: { accountRole: 'serviceProvider' }, title: 'Manage service providers | Munasaba' },
  { path: 'contact-inbox', component: ContactInbox, title: 'Contact inbox | Munasaba' },
  { path: 'reports', component: ReportsAnalytics, title: 'Reports & Analytics | Munasaba' },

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

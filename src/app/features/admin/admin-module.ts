import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { AdminRoutingModule } from './admin-routing-module';
import { AdminDashboard } from './pages/admin-dashboard';
import { ManageUsers } from './pages/manage-users';
import { ManageCompanies } from './pages/manage-companies';
import { ManageProducts } from './pages/manage-products';
import { ManageServices } from './pages/manage-services';
import { ManageCategories } from './pages/manage-categories';
import { ManageTransactions } from './pages/manage-transactions';
import { ManageBookings } from './pages/manage-bookings';
import { AdminAssistant } from './pages/admin-assistant';

@NgModule({
  declarations: [AdminDashboard, ManageUsers, ManageCompanies, ManageProducts, ManageServices, ManageCategories, ManageTransactions, ManageBookings, AdminAssistant],
  imports: [SharedModule, AdminRoutingModule],
})
export class AdminModule {}

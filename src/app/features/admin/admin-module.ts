import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { AdminRoutingModule } from './admin-routing-module';
import { AdminDashboard } from './pages/admin-dashboard';
import { ManageUsers } from './pages/manage-users';
import { ManageCompanies } from './pages/manage-companies';

@NgModule({
  declarations: [AdminDashboard, ManageUsers, ManageCompanies],
  imports: [SharedModule, AdminRoutingModule],
})
export class AdminModule {}

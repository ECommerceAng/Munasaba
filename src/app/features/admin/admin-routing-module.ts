import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AdminDashboard } from './pages/admin-dashboard';
import { ManageUsers } from './pages/manage-users';
import { ManageCompanies } from './pages/manage-companies';

const routes: Routes = [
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

import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { CompanyList } from './pages/company-list/company-list';
import { CompanyProfile } from './pages/company-profile/company-profile';

const routes: Routes = [
  { path: '', component: CompanyList },
  { path: ':id', component: CompanyProfile },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class CompaniesRoutingModule {}

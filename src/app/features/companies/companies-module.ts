import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { CompaniesRoutingModule } from './companies-routing-module';
import { CompanyList } from './pages/company-list/company-list';
import { CompanyProfile } from './pages/company-profile/company-profile';

@NgModule({
  declarations: [CompanyList, CompanyProfile],
  imports: [SharedModule, CompaniesRoutingModule],
})
export class CompaniesModule {}

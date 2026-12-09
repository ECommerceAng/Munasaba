import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { approvedGuard } from '@core/auth/auth.guard';
import { MyCompany } from './pages/my-company/my-company';
import { SellerHome } from './pages/seller-home/seller-home';

const routes: Routes = [
  // Pending suppliers can open this one (they need it to get approved)
  { path: 'company', component: MyCompany },

  // Everything below needs an APPROVED account. Teammates: add seller pages here.
  {
    path: '',
    canActivate: [approvedGuard],
    children: [{ path: '', component: SellerHome }],
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class SellerRoutingModule {}

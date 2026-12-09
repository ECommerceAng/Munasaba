import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { MyReviewsComponent } from './pages/my-reviews/my-reviews';

const routes: Routes = [{ path: '', redirectTo: 'my-reviews', pathMatch: 'full' }, { path: 'my-reviews', component: MyReviewsComponent }];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class AccountRoutingModule {}

import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { AccountRoutingModule } from './account-routing-module';
import { MyReviewsComponent } from './pages/my-reviews/my-reviews';

@NgModule({
  declarations: [MyReviewsComponent],
  imports: [SharedModule, AccountRoutingModule],
})
export class AccountModule {}

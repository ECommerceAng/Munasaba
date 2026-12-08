import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { VenuesRoutingModule } from './venues-routing-module';

@NgModule({
  declarations: [],
  imports: [SharedModule, VenuesRoutingModule],
})
export class VenuesModule {}

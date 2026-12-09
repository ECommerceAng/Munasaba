import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { PublicRoutingModule } from './public-routing-module';
import { Home } from './pages/home/home';

@NgModule({
  declarations: [Home],
  imports: [SharedModule, PublicRoutingModule],
})
export class PublicModule {}

import { PackagesPage } from './pages/packages';
import { NotFoundPage } from './pages/not-found';
import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { PublicRoutingModule } from './public-routing-module';
import { Home } from './pages/home/home';
import { HomeHero } from './pages/home/home-hero/home-hero';
import { About } from './pages/about/about';
import { Contact } from './pages/contact/contact';

@NgModule({
  declarations: [Home, HomeHero, About, Contact, PackagesPage, NotFoundPage],
  imports: [SharedModule, PublicRoutingModule],
})
export class PublicModule {}

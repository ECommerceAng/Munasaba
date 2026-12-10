import { PackagesPage } from './pages/packages';
import { NotFoundPage } from './pages/not-found';
import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { Home } from './pages/home/home';
import { About } from './pages/about/about';
import { Contact } from './pages/contact/contact';

const routes: Routes = [
  { path: '', pathMatch: 'full', component: Home },
  {path:'packages',component:PackagesPage},
  {path:'packages/:id',component:PackagesPage},
  { path: 'about', component: About },
  { path: 'contact', component: Contact },
  {path:'**',component:NotFoundPage},
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class PublicRoutingModule {}

import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { PublicLayout } from './layouts/public-layout/public-layout';
import { SellerLayout } from './layouts/seller-layout/seller-layout';
import { AdminLayout } from './layouts/admin-layout/admin-layout';
import { roleGuard } from './core/auth/auth.guard';

const routes: Routes = [
  {
    path: 'seller',
    component: SellerLayout,
    // allowPending: pending suppliers can reach /seller/company; other seller pages use approvedGuard
    canActivate: [roleGuard(['equipmentOwner', 'serviceProvider'], { allowPending: true })],
    children: [
      {
        path: '',
        loadChildren: () => import('./features/seller/seller-module').then((m) => m.SellerModule),
      },
    ],
  },
  {
    path: 'admin',
    component: AdminLayout,
    canActivate: [roleGuard(['admin'])],
    children: [
      {
        path: '',
        loadChildren: () => import('./features/admin/admin-module').then((m) => m.AdminModule),
      },
    ],
  },
  {
    path: '',
    component: PublicLayout,
    // 'public' has an empty path, so it stays last
    children: [
      {
        path: 'marketplace',
        loadChildren: () =>
          import('./features/marketplace/marketplace-module').then((m) => m.MarketplaceModule),
      },
      {
        path: 'rentals',
        loadChildren: () =>
          import('./features/rentals/rentals-module').then((m) => m.RentalsModule),
      },
      {
        path: 'services',
        loadChildren: () =>
          import('./features/services/services-module').then((m) => m.ServicesModule),
      },
      {
        path: 'venues',
        loadChildren: () => import('./features/venues/venues-module').then((m) => m.VenuesModule),
      },
      {
        path: 'catering',
        loadChildren: () =>
          import('./features/catering/catering-module').then((m) => m.CateringModule),
      },
      {
        path: 'events',
        loadChildren: () => import('./features/events/events-module').then((m) => m.EventsModule),
      },
      {
        path: 'shop',
        loadChildren: () => import('./features/shop/shop-module').then((m) => m.ShopModule),
      },
      {
        path: 'companies',
        loadChildren: () =>
          import('./features/companies/companies-module').then((m) => m.CompaniesModule),
      },
      {
        path: 'account',
        loadChildren: () =>
          import('./features/account/account-module').then((m) => m.AccountModule),
      },
      { path: 'ai', loadChildren: () => import('./features/ai/ai-module').then((m) => m.AiModule) },
      { path: '', redirectTo: '/home', pathMatch: 'full' },
      { path: 'home', loadChildren: () => import('./features/public/public-module').then((m) => m.PublicModule) },
      { path: '', loadChildren: () => import('./features/public/public-module').then((m) => m.PublicModule) },
    ],
  },
];

@NgModule({
  imports: [
    RouterModule.forRoot(routes, {
      scrollPositionRestoration: 'top',
      anchorScrolling: 'enabled',
    }),
  ],
  exports: [RouterModule],
})
export class AppRoutingModule {}

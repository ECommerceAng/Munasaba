import { customerGuard } from '@core/auth/auth.guard';
import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { ProductsListingComponent } from './pages/products-listing/products-listing';
import { ProductDetailsComponent } from './pages/product-details/product-details';
import { CompareProductsComponent } from './pages/compare-products/compare-products';
import { WishlistComponent } from './pages/wishlist/wishlist';
import { AdvancedSearchComponent } from './pages/advanced-search/advanced-search';

const routes: Routes = [
  { path: '', redirectTo: 'products', pathMatch: 'full' },
  { path: 'products', component: ProductsListingComponent },
  { path: 'products/:id', component: ProductDetailsComponent },
  { path: 'compare', component: CompareProductsComponent },
  { path: 'wishlist', component: WishlistComponent, canActivate: [customerGuard] },
  { path: 'search', component: AdvancedSearchComponent },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class MarketplaceRoutingModule {}

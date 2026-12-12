import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { MarketplaceRoutingModule } from './marketplace-routing-module';
import { ProductsListingComponent } from './pages/products-listing/products-listing';
import { ProductDetailsComponent } from './pages/product-details/product-details';
import { CompareProductsComponent } from './pages/compare-products/compare-products';
import { WishlistComponent } from './pages/wishlist/wishlist';
import { AdvancedSearchComponent } from './pages/advanced-search/advanced-search';
import { MarketplaceTabs } from './components/marketplace-tabs';

@NgModule({
  declarations: [ProductsListingComponent, ProductDetailsComponent, CompareProductsComponent, WishlistComponent, AdvancedSearchComponent, MarketplaceTabs],
  imports: [SharedModule, MarketplaceRoutingModule],
})
export class MarketplaceModule {}

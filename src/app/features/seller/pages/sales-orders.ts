import { Component } from '@angular/core';
import { ShopPage } from '../../shop/pages/shop-page';

@Component({
  selector: 'app-sales-orders',
  standalone: false,
  templateUrl: '../../shop/pages/shop-page.html',
})
export class SalesOrders extends ShopPage {}

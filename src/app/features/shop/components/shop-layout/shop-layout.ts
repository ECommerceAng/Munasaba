import { Component, Input } from '@angular/core';
import { SharedModule } from '@shared/shared-module';
import { shopConfig } from '../../data-access/shop-config';

@Component({
  selector: 'app-shop-layout',
  standalone: true,
  imports: [SharedModule],
  templateUrl: './shop-layout.html',
  styleUrl: './shop-layout.scss',
})
export class ShopLayout {
  @Input() title: string = '';
  @Input() navigationOnly: boolean = false;
  readonly previewMode: boolean = shopConfig.previewMode;
}

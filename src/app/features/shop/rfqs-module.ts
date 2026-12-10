import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';
import { Rfqs } from './pages/rfqs/rfqs';
import { ShopLayout } from './components/shop-layout/shop-layout';
@NgModule({ declarations: [Rfqs], imports: [SharedModule, ShopLayout], exports: [Rfqs] })
export class RfqsModule {}

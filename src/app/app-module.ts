import { NgModule, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { BrowserModule } from '@angular/platform-browser';
import { AppRoutingModule } from './app-routing-module';
import { App } from './app';
import { PublicLayout } from './layouts/public-layout/public-layout';
import { SellerLayout } from './layouts/seller-layout/seller-layout';
import { AdminLayout } from './layouts/admin-layout/admin-layout';
import { SharedModule } from './shared/shared-module';

@NgModule({
  declarations: [App, PublicLayout, SellerLayout, AdminLayout],
  imports: [BrowserModule, AppRoutingModule, SharedModule],
  providers: [provideBrowserGlobalErrorListeners(), provideHttpClient(withInterceptorsFromDi())],
  bootstrap: [App],
})
export class AppModule {}

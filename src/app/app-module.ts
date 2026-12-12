import { NgModule, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { BrowserModule } from '@angular/platform-browser';
import { AppRoutingModule } from './app-routing-module';
import { App } from './app';
import { PublicLayout } from './layouts/public-layout/public-layout';
import { SellerLayout } from './layouts/seller-layout/seller-layout';
import { AdminLayout } from './layouts/admin-layout/admin-layout';
import { AdminRibbonScroll } from './layouts/admin-layout/admin-ribbon-scroll';
import { SharedModule } from './shared/shared-module';
import { PreferencesService } from './core/preferences/preferences.service';
import { IdleLogoutService } from './core/auth/idle-logout.service';

@NgModule({
  declarations: [App, PublicLayout, SellerLayout, AdminLayout],
  imports: [BrowserModule, AppRoutingModule, SharedModule, AdminRibbonScroll],
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withInterceptorsFromDi()),
    // start language/currency (applies RTL + saved preferences)
    provideAppInitializer(() => {
      inject(PreferencesService);
      inject(IdleLogoutService).start(); // auto logout after 30 min without activity
    }),
  ],
  bootstrap: [App],
})
export class AppModule {}

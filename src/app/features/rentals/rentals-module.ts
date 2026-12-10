import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { RentalCheckout } from './pages/rental-checkout';
import { RentalDetails } from './pages/rental-details';
import { RentalLanguageToggle } from './rental-language-toggle';
import { RentalTranslatePipe } from './rental-translate.pipe';
import { RentalSignaturePad } from './components/rental-signature-pad';
import { RentalAgreementDocument } from './components/rental-agreement-document';
import { RentalsRoutingModule } from './rentals-routing-module';

@NgModule({
  declarations: [RentalDetails, RentalCheckout],
  imports: [SharedModule, RentalsRoutingModule, RentalLanguageToggle, RentalTranslatePipe, RentalSignaturePad, RentalAgreementDocument],
})
export class RentalsModule {}

import { EquipmentAiPage } from './pages/equipment-ai-page';
// TODO: Ahmad's event-designer-page file was not pushed to main; re-enable once it is.
// import { EventDesignerPage } from './pages/event-designer-page';
import { EquipmentMatchCard } from './components/equipment-match-card';
import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { AiRoutingModule } from './ai-routing-module';

@NgModule({
  declarations: [EquipmentAiPage, EquipmentMatchCard],
  imports: [SharedModule, AiRoutingModule],
})
export class AiModule {}

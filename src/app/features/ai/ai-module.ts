import { EquipmentAiPage } from './pages/equipment-ai-page';
import { EventDesignerPage } from './pages/event-designer-page';
import { EquipmentMatchCard } from './components/equipment-match-card';
import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { AiRoutingModule } from './ai-routing-module';

@NgModule({
  declarations: [EquipmentAiPage, EquipmentMatchCard, EventDesignerPage],
  imports: [SharedModule, AiRoutingModule],
})
export class AiModule {}

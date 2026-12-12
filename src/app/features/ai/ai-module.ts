import { UserAssistantPage } from './pages/user-assistant';
import { EquipmentAiPage } from './pages/equipment-ai-page';
import { EventDesignerPage } from './pages/event-designer-page';
import { RoomScannerPage } from './pages/room-scanner-page';
import { EventAiToolsPage } from './pages/event-ai-tools-page';
import { QuoteAnalyzerPage } from './pages/quote-analyzer-page';
import { EquipmentMatchCard } from './components/equipment-match-card';
import { EquipmentQrLabel } from './components/equipment-qr-label';
import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { AiRoutingModule } from './ai-routing-module';

@NgModule({
  declarations: [
    UserAssistantPage,
    EquipmentAiPage,
    EquipmentMatchCard,
    EquipmentQrLabel,
    EventDesignerPage,
    RoomScannerPage,
    EventAiToolsPage,
    QuoteAnalyzerPage,
  ],
  imports: [SharedModule, AiRoutingModule],
})
export class AiModule {}

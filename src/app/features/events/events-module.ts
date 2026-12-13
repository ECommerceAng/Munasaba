import { NgModule } from '@angular/core';
import { SharedModule } from '@shared/shared-module';

import { EventsRoutingModule } from './events-routing-module';
import { MyEvents } from './pages/my-events/my-events';
import { EventForm } from './pages/event-form/event-form';
import { EventDetails } from './pages/event-details/event-details';
import { EventRequirements } from './pages/event-requirements/event-requirements';
import { EventAiHistory } from './components/event-ai-history';

@NgModule({
  declarations: [MyEvents, EventForm, EventDetails, EventRequirements],
  imports: [SharedModule, EventsRoutingModule, EventAiHistory],
})
export class EventsModule {}

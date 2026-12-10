import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { customerGuard } from '@core/auth/auth.guard';
import { MyEvents } from './pages/my-events/my-events';
import { EventForm } from './pages/event-form/event-form';
import { EventDetails } from './pages/event-details/event-details';
import { EventRequirements } from './pages/event-requirements/event-requirements';

const routes: Routes = [
  {
    path: '',
    canActivate: [customerGuard],
    canActivateChild: [customerGuard],
    children: [
      { path: '', component: MyEvents },
      { path: 'new', component: EventForm },
      { path: ':id', component: EventDetails },
      { path: ':id/edit', component: EventForm },
      { path: ':id/requirements', component: EventRequirements },
    ],
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class EventsRoutingModule {}

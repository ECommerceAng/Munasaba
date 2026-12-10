import { customerGuard, roleGuard } from '@core/auth/auth.guard';
import { EquipmentAiPage } from './pages/equipment-ai-page';
import { EventDesignerPage } from './pages/event-designer-page';
import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';

const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'equipment' },
  { path: 'designer', component: EventDesignerPage, canActivate: [customerGuard] },
  ...[
    { path: 'equipment', mode: 'recommend' },
    { path: 'comparison', mode: 'compare' },
    { path: 'visual-search', mode: 'visual' },
  ].map((route) => ({
    path: route.path,
    component: EquipmentAiPage,
    canActivate: [customerGuard],
    data: { mode: route.mode },
  })),
  ...[
    { path: 'seller-assistant', mode: 'seller' },
    { path: 'photo-enhancer', mode: 'enhance' },
    { path: 'condition-check', mode: 'condition' },
    { path: 'pricing-advisor', mode: 'pricing' },
    { path: 'inventory-tracking', mode: 'tracking' },
  ].map((route) => ({
    path: route.path,
    component: EquipmentAiPage,
    canActivate: [roleGuard(['equipmentOwner'])],
    data: { mode: route.mode },
  })),
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class AiRoutingModule {}

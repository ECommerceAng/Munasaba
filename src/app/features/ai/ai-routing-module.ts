import { customerGuard, roleGuard } from '@core/auth/auth.guard';
import { EquipmentAiPage } from './pages/equipment-ai-page';
import { EventDesignerPage } from './pages/event-designer-page';
import { RoomScannerPage } from './pages/room-scanner-page';
import { UserAssistantPage } from './pages/user-assistant';
import { EventAiToolsPage } from './pages/event-ai-tools-page';
import { QuoteAnalyzerPage } from './pages/quote-analyzer-page';
import { EVENT_AI_TOOLS } from './data-access/event-ai-tools';
import { NgModule } from '@angular/core';
import { Router, RouterModule, Routes } from '@angular/router';
import { inject } from '@angular/core';

const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'equipment' },
  {
    path: 'assistant',
    component: UserAssistantPage,
    canActivate: [roleGuard(['customer', 'equipmentOwner', 'serviceProvider'])],
    title: 'AI assistant | Munasaba',
  },
  { path: 'designer', component: EventDesignerPage, canActivate: [customerGuard] },
  { path: 'room-scanner', component: RoomScannerPage, canActivate: [customerGuard] },
  {
    path: 'quote-analyzer',
    component: QuoteAnalyzerPage,
    canActivate: [customerGuard],
    title: 'AI Contract & Quote Analyzer | Munasaba',
  },
  ...EVENT_AI_TOOLS.map((t) => ({
    path: t.path,
    component: EventAiToolsPage,
    canActivate: [customerGuard],
    data: { mode: t.mode },
  })),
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
  ].map((route) => ({
    path: route.path,
    redirectTo: ({ queryParams }: { queryParams: Record<string, string> }) =>
      inject(Router).createUrlTree(['/seller/manage-products'], {
        queryParams,
        fragment: 'product-ai',
      }),
  })),
  ...[{ path: 'inventory-tracking', mode: 'tracking' }].map((route) => ({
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

import { ApiBooking } from '../../../services/data-access/member-five-api.contract';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AiService } from '@core/ai/ai.service';
import { AuthService } from '@core/auth/auth.service';
import { EventsService, InvitationDeliveryError } from '../../data-access/events.service';
import { ConfirmationService } from '@shared/components/confirmation-dialog/confirmation.service';
import {
  EventItem,
  OrderSummary,
  RentalSummary,
  newAiSession, EventTask, eventMembers, eventAccess, eventTasks, eventMessages,
} from '../../data-access/event.model';
import {
  BUDGET_PROMPT_VERSION,
  BUDGET_SYSTEM_PROMPT,
  BudgetPlanResult,
  budgetUserPrompt,
  validateBudgetPlan,
} from '../../data-access/budget-planner';

const CANCELLED = ['cancelled', 'rejected'];

@Component({
  selector: 'app-event-details',
  standalone: false,
  styleUrl: '../events-page.scss',
  templateUrl: './event-details.html',
})
export class EventDetails {
  private readonly api = inject(EventsService);
  private readonly ai = inject(AiService);
  private readonly auth = inject(AuthService);
  private readonly confirmation = inject(ConfirmationService);

  protected readonly event = signal<EventItem | null>(null);
  /** The details page shows one section at a time to keep it short. */
  protected readonly tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'budget', label: 'Budget' },
    { id: 'bookings', label: 'Orders & bookings' },
    { id: 'team', label: 'Team & schedule' },
    { id: 'report', label: 'Report' },
    { id: 'analyses', label: 'AI analyses' },
  ] as const;
  protected readonly tab = signal<'overview' | 'budget' | 'bookings' | 'team' | 'report' | 'analyses'>('overview');
  protected statusTone(status: string): string {
    if (['confirmed', 'completed'].includes(status)) return 'success';
    if (status === 'cancelled') return 'danger';
    if (status === 'planning') return 'info';
    return 'warning';
  }
  protected readonly error = signal('');
  protected readonly orders = signal<OrderSummary[] | null>(null);
  protected readonly rentals = signal<RentalSummary[] | null>(null);
  protected readonly linkedError = signal('');
  protected readonly bookings = signal<ApiBooking[] | null>(null);
  protected readonly bookingNames = signal<Record<string, string>>({});
  /** Money committed through orders and rentals that were not cancelled or rejected. */
  protected readonly spent = computed(() =>
    [
      ...(this.orders() ?? []).map((o) => [o.orderStatus, o.totalPrice] as const),
      ...(this.rentals() ?? []).map((r) => [r.rentalStatus, Math.max(0, r.totalPrice - (Number(r.securityDeposit) || 0))] as const),
      ...(this.bookings() ?? []).map((b) => [b.status, b.totalPrice] as const),
    ]
      .filter(([status]) => !CANCELLED.includes(status))
      .reduce((sum, [, price]) => sum + (Number(price) || 0), 0),
  );

  protected readonly doneCount = computed(
    () => this.event()?.requirements.filter((r) => r.status === 'done').length ?? 0,
  );
  protected readonly progress = computed(() => {
    const total = this.event()?.requirements.length ?? 0;
    return total ? Math.round((this.doneCount() / total) * 100) : 0;
  });
  protected readonly budgetPlan = computed(() => Object.entries(this.event()?.budgetPlan ?? {}));
  protected readonly planned = computed(() => this.budgetPlan().reduce((sum, [, v]) => sum + v, 0));

  protected budgetCategory='';protected budgetAmount:number|null=null;
  protected async addBudget(){if(!this.budgetCategory.trim()||this.budgetAmount===null)return;await this.savePlanning({budgetPlan:{...this.event()!.budgetPlan,[this.budgetCategory.trim().slice(0,80)]:Number(this.budgetAmount)}});if(!this.planningError()){this.budgetCategory='';this.budgetAmount=null;}}
  protected taskTitle='';protected assignee='';protected scheduleTitle='';protected scheduleStart='';protected scheduleEnd='';protected teamEmail='';protected teamRole:'planner'|'coordinator'|'finance'='planner';protected readonly working = signal(false);protected readonly planningError = signal('');
  protected get own(){return this.event()?.userId===this.auth.profile()?.id;}
  protected get access(){const e=this.event();return e?eventAccess(e,this.auth.profile()?.id||''):undefined;}
  protected get canPlan(){return ['owner','planner','coordinator'].includes(this.access||'');}
  protected get team(){return this.event()?eventMembers(this.event()!):[];}
  protected get tasks():EventTask[]{return this.event()?eventTasks(this.event()!):[];}
  protected taskDue='';
  protected readonly today=new Date().toLocaleDateString('en-CA');
  protected memberName(id:string|null){return id?this.team.find(m=>m.userId===id)?.name??'Team member':'Event owner';}

  // ----- Event management dashboard (brief #25) -----
  protected readonly dashboard = computed(() => {
    const e = this.event();
    if (!e) return null;
    const tasks = eventTasks(e);
    const active = <T,>(list: T[] | null, status: (x: T) => string) =>
      (list ?? []).filter((x) => !CANCELLED.includes(status(x))).length;
    const days = Math.ceil((Date.parse(e.startDate) - Date.parse(this.today)) / 86400000);
    return {
      tasksDone: tasks.filter((t) => t.done).length,
      tasksTotal: tasks.length,
      overdue: tasks.filter((t) => !t.done && t.dueDate && t.dueDate < this.today).length,
      scheduleItems: e.schedule.length,
      suppliers:
        active(this.orders(), (o) => o.orderStatus) +
        active(this.rentals(), (r) => r.rentalStatus) +
        active(this.bookings(), (b) => b.status),
      paidPercent: e.budget > 0 ? Math.round((this.paid() / e.budget) * 100) : 0,
      daysLeft: Number.isFinite(days) ? days : null,
      teamSize: eventMembers(e).filter((m) => m.status === 'accepted').length,
    };
  });

  /** AI tools that work on this event (brief #13, #16, #17, #20, #21). */
  protected readonly aiTools = [
    { path: 'schedule-generator', label: '🕒 Schedule' },
    { path: 'feasibility', label: '✅ Feasibility' },
    { path: 'layout-optimizer', label: '📐 Layout' },
    { path: 'risk-planner', label: '⚠ Risks' },
    { path: 'sustainability', label: '🌱 Sustainability' },
  ];
  /** Saved AI risk plan and sustainability plan, read defensively (stored data). */
  protected readonly savedRisks = computed(() =>
    (this.event()?.risks ?? [])
      .filter((r): r is { title: string; backup?: string; impact?: string } =>
        !!r && typeof (r as { title?: unknown }).title === 'string')
      .slice(0, 10),
  );
  protected readonly greenActions = computed(() => {
    const plan = this.event()?.sustainabilityPlan as { actions?: unknown } | undefined;
    return (Array.isArray(plan?.actions) ? plan.actions : [])
      .filter((a): a is { action: string; area?: string } =>
        !!a && typeof (a as { action?: unknown }).action === 'string')
      .slice(0, 10);
  });

  // ----- Team messages (brief #26) -----
  protected chatText='';
  protected get messages(){return this.event()?eventMessages(this.event()!).slice(-50):[];}
  protected get canChat(){return !!this.access;}
  protected async sendMessage(){
    const text=this.chatText.trim();
    if(!text||this.working())return;
    this.working.set(true);this.planningError.set('');
    try{this.event.set(await this.api.postMessage(this.event()!.id,text));this.chatText='';}
    catch(e){this.planningError.set(e instanceof Error?e.message:'Could not send the message.');}
    finally{this.working.set(false);}
  }
  protected readonly paid=computed(()=>[...(this.orders()||[]).map(o=>o.payment?.status==='paid'?o.totalPrice:0),...(this.rentals()||[]).map(r=>r.payment?.status==='paid'?Math.max(0,r.totalPrice-Number(r.securityDeposit||0)):0),...(this.bookings()||[]).map(b=>b.payment?.status==='paid'?b.totalPrice:0)].reduce((n,v)=>n+Number(v||0),0));
  protected async savePlanning(changes:Partial<EventItem>){if(this.working())return;this.working.set(true);this.planningError.set('');try{this.event.set(await firstValueFrom(this.api.update(this.event()!.id,changes)));}catch(e){this.planningError.set(e instanceof Error?e.message:'Could not save planning details.');}finally{this.working.set(false);}}
  protected async addTask(){if(!this.taskTitle.trim()||!this.canPlan)return;await this.savePlanning({tasks:[...this.tasks,{id:crypto.randomUUID(),title:this.taskTitle.trim().slice(0,200),assigneeId:this.assignee||null,done:false,...(this.taskDue?{dueDate:this.taskDue}:{})}]});if(!this.planningError()){this.taskTitle='';this.taskDue='';}}
  protected toggleTask(task:EventTask,done:boolean){void this.savePlanning({tasks:this.tasks.map(t=>t.id===task.id?{...t,done}:t)});}
  protected async removeTask(id:string){const task=this.tasks.find(t=>t.id===id);if(!task||!(await this.confirmation.confirm({title:`Remove task “${task.title}”?`,message:'This task will be removed from the event plan.',confirmLabel:'Remove',tone:'danger'})))return;await this.savePlanning({tasks:this.tasks.filter(t=>t.id!==id)});}
  protected async addSlot(){if(!this.scheduleTitle.trim()||!this.canPlan)return;await this.savePlanning({schedule:[...this.event()!.schedule,{id:crypto.randomUUID(),title:this.scheduleTitle.trim().slice(0,200),startTime:this.scheduleStart,endTime:this.scheduleEnd}].sort((a,b)=>a.startTime.localeCompare(b.startTime))});if(!this.planningError())this.scheduleTitle='';}
  protected async removeSlot(id:string){const event=this.event();const slot=event?.schedule.find(s=>s.id===id);if(!event||!slot||!(await this.confirmation.confirm({title:`Remove “${slot.title}” from the schedule?`,message:'This schedule item will be removed from the event.',confirmLabel:'Remove',tone:'danger'})))return;await this.savePlanning({schedule:event.schedule.filter(s=>s.id!==id)});}
  protected readonly invitationNotice = signal('');
  protected async invite(){
    if(this.working())return;
    this.working.set(true);this.planningError.set('');this.invitationNotice.set('');
    try{this.event.set(await this.api.invite(this.event()!.id,this.teamEmail,this.teamRole));this.teamEmail='';this.invitationNotice.set('Invitation saved and email sent.');}
    catch(e){if(e instanceof InvitationDeliveryError){this.event.set(e.event);this.teamEmail='';}this.planningError.set(e instanceof Error?e.message:'Could not invite this customer.');}
    finally{this.working.set(false);}
  }
  protected async resendInvitation(memberId:string){
    if(this.working())return;
    this.working.set(true);this.planningError.set('');this.invitationNotice.set('');
    try{await this.api.resendInvitation(this.event()!.id,memberId);this.invitationNotice.set('Invitation email sent.');}
    catch(e){this.planningError.set(e instanceof Error?e.message:'The invitation email could not be sent.');}
    finally{this.working.set(false);}
  }
  protected async removeMember(id:string){const member=this.team.find(m=>m.userId===id);if(!member||!(await this.confirmation.confirm({title:`Remove ${member.name} from the team?`,message:'This person will lose access to the event team.',confirmLabel:'Remove',tone:'danger'})))return;await this.savePlanning({teamMembers:this.team.filter(m=>m.userId!==id)});}
  protected complete(){void this.savePlanning({status:'completed'});}
  // AI Budget Planner: suggestion is shown first and saved only when the user applies it.
  protected readonly aiPlan = signal<(BudgetPlanResult & { model: string; ms: number }) | null>(
    null,
  );
  protected readonly aiBusy = signal(false);
  protected readonly aiError = signal('');
  protected readonly aiPlanEntries = computed(() => Object.entries(this.aiPlan()?.plan ?? {}));
  /** Customer's needs for the AI Budget Planner (brief #5), e.g. "buffet, DJ, outdoor lighting". */
  protected budgetNeeds = '';
  /** Over-budget alerts: committed costs or the AI's minimum estimate above the budget. */
  protected readonly budgetAlerts = computed(() => {
    const e = this.event();
    if (!e) return [];
    const alerts: string[] = [];
    if (this.spent() > e.budget)
      alerts.push(`Committed costs (${Math.round(this.spent())} JOD) are over the budget (${e.budget} JOD).`);
    if (this.planned() > e.budget)
      alerts.push(`The budget plan (${Math.round(this.planned())} JOD) is over the budget (${e.budget} JOD).`);
    const min = this.aiPlan()?.minimumNeeded;
    if (min && min > e.budget)
      alerts.push(`The AI estimates this event needs at least ${min} JOD, which is over the budget of ${e.budget} JOD.`);
    return alerts;
  });

  protected async suggestBudget(): Promise<void> {
    const e = this.event()!;
    this.aiBusy.set(true);
    this.aiError.set('');
    try {
      const res = await this.ai.json(BUDGET_SYSTEM_PROMPT, budgetUserPrompt(e, this.budgetNeeds));
      this.aiPlan.set({
        ...validateBudgetPlan(res.data, e.budget),
        model: res.model,
        ms: res.processingTimeMs,
      });
    } catch {
      this.aiError.set('The AI could not make a plan right now. Try again.');
    } finally {
      this.aiBusy.set(false);
    }
  }

  protected async applyBudget(): Promise<void> {
    const e = this.event()!;
    const suggestion = this.aiPlan()!;
    this.aiBusy.set(true);
    this.aiError.set('');
    try {
      const saved = await firstValueFrom(this.api.update(e.id, { budgetPlan: suggestion.plan }));
      this.event.set({ ...e, budgetPlan: saved.budgetPlan });
      this.aiPlan.set(null);
      // History record; the plan itself is already saved on the event.
      await firstValueFrom(
        this.api.saveAiSession(
          newAiSession({
            userId: this.auth.profile()?.id ?? '',
            eventId: e.id,
            featureType: 'budget-planner',
            title: `Budget plan for ${e.name}`,
            input: {
              eventType: e.eventType,
              guestsCount: e.guestsCount,
              budget: e.budget,
              needs: this.budgetNeeds.trim().slice(0, 500),
            },
            output: {
              plan: suggestion.plan,
              tips: suggestion.tips,
              minimumNeeded: suggestion.minimumNeeded,
              alternatives: suggestion.alternatives,
            },
            modelName: suggestion.model,
            promptVersion: BUDGET_PROMPT_VERSION,
            processingTimeMs: suggestion.ms,
            dataReferences: [{ resource: 'events', id: e.id }],
          }),
        ),
      ).catch(() => {}); // losing the history entry must not undo the applied plan
    } catch {
      this.aiError.set('Could not save the plan. Try again.');
    } finally {
      this.aiBusy.set(false);
    }
  }

  constructor() {
    const id = inject(ActivatedRoute).snapshot.paramMap.get('id')!;
    const api = this.api;
    void this.load(id);
  }
  private async load(id: string): Promise<void> {
    try {
      const event = await firstValueFrom(this.api.get(id));
      this.event.set(event);
      const userId = event.userId;
      const results = await Promise.allSettled([
        firstValueFrom(this.api.ordersFor(id)), firstValueFrom(this.api.rentalsFor(id)), firstValueFrom(this.api.bookingsFor(id)),
      ]);
      const [orders, rentals, bookings] = results;
      this.orders.set(orders.status === 'fulfilled' ? orders.value.filter(o => o.userId === userId) : []);
      this.rentals.set(rentals.status === 'fulfilled' ? rentals.value.filter(r => r.userId === userId) : []);
      this.bookings.set(bookings.status === 'fulfilled' ? bookings.value.filter(b => b.userId === userId) : []);
      const names = await Promise.all([...new Set(this.bookings()!.map(b => b.serviceId))].map(async serviceId => {
        try { return [serviceId, (await firstValueFrom(this.api.getService(serviceId))).name] as const; }
        catch { return [serviceId, 'Booking'] as const; }
      }));
      if (this.event()?.id === id) this.bookingNames.set(Object.fromEntries(names));
      if (results.some(r => r.status === 'rejected')) this.linkedError.set('Some linked transactions could not be loaded. Refresh before using the budget total.');
    } catch { this.error.set('Event not found or does not belong to your account.'); }
  }
}

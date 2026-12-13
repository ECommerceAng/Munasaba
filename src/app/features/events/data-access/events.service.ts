import { newestFirst } from '@core/models/newest-first';
import { AiSessionsApiService } from '@core/api/ai-sessions-api.service';
import { AuthService } from '@core/auth/auth.service';
import { ApiBooking } from '../../services/data-access/member-five-api.contract';
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, catchError, map, of, throwError, from, switchMap, firstValueFrom } from 'rxjs';
import { AppUser } from '@core/models/user.model';
import { eventAccess, eventMembers, eventMessages, EventMessage, EventTeamMember } from './event.model';
import { environment } from '../../../../environments/environment';
import { EventInvitationEmailService } from './event-invitation-email.service';
import {
  AiSession,
  CompanySummary,
  EventItem,
  OrderSummary,
  ProductSummary,
  RentalSummary,
  ServiceSummary,
} from './event.model';

export class InvitationDeliveryError extends Error {
  constructor(readonly event: EventItem, message: string) { super(message); }
}

@Injectable({ providedIn: 'root' })
export class EventsService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly aiHistory = inject(AiSessionsApiService);
  private readonly invitationEmail = inject(EventInvitationEmailService);
  private readonly url = `${environment.api.eventPlanning}/events`;

  /** MockAPI answers a filter with no matches with 404 instead of []. */
  private list<T>(url: string, params: Record<string, string>): Observable<T[]> {
    return this.http
      .get<T[]>(url, { params })
      .pipe(
        map(newestFirst),
        catchError((err: HttpErrorResponse) =>
          err.status === 404 ? of([]) : throwError(() => err),
        ),
      );
  }

  /** MockAPI filters match substrings (userId=1 also returns 10, 11), so filter exactly here. */
  private byField<T>(url: string, field: keyof T & string, value: string): Observable<T[]> {
    return this.list<T>(url, { [field]: value }).pipe(
      map((list) => list.filter((x) => x[field] === value)),
    );
  }

  listByUser(userId: string): Observable<EventItem[]> {
    return from(this.auth.ready).pipe(switchMap(() => {
      if (this.auth.requireAccount(['customer']).id !== userId) return throwError(() => new Error('These events do not belong to your account.'));
      return this.byField<EventItem>(this.url,'userId',userId);
    }));
  }
  listAccessible(userId:string):Observable<EventItem[]> {
    return from(this.auth.ready).pipe(switchMap(()=>{
      if(this.auth.requireAccount(['customer']).id!==userId)throw new Error('These events do not belong to your account.');
      return this.list<EventItem>(this.url,{}).pipe(map(events=>events.filter(e=>e.userId===userId||eventMembers(e).some(m=>m.userId===userId))));
    }));
  }

  get(id: string): Observable<EventItem> {
    return from(this.auth.ready).pipe(switchMap(() => {
      const user = this.auth.requireAccount(['customer']);
      return this.http.get<EventItem>(`${this.url}/${id}`).pipe(map(event => {
        if (!eventAccess(event,user.id)) throw new Error('This event does not belong to your account.');
        return event;
      }));
    }));
  }

  create(event: Omit<EventItem,'id'>): Observable<EventItem> {
    return from(this.auth.ready).pipe(switchMap(() => {
      const user = this.auth.requireAccount(['customer']);
      if (event.userId !== user.id) return throwError(() => new Error('Create events only for your own account.'));
      return this.http.post<EventItem>(this.url,{...event,userId: user.id});
    }));
  }

  /** MockAPI PUT merges: send only the fields that changed. */
  update(id: string, changes: Partial<EventItem>): Observable<EventItem> {
    return this.get(id).pipe(switchMap(event => from(this.saveChanges(event,changes))));
  }
  private async saveChanges(event:EventItem,changes:Partial<EventItem>) {
    const actor=this.auth.requireAccount(['customer']);const access=eventAccess(event,actor.id);
    const fields=access==='finance'?['budgetPlan','messages']:['tasks','schedule','messages'];
    if(access!=='owner'&&Object.keys(changes).some(k=>!fields.includes(k)))throw new Error('Your event role cannot make this change.');
    if(changes.budgetPlan&&Object.values(changes.budgetPlan).some(v=>typeof v!=='number'||!Number.isFinite(v)||v<0))throw new Error('Budget amounts must be valid non-negative numbers.');
    if(changes.schedule?.some(s=>!s.title?.trim()||!/^([01]\d|2[0-3]):[0-5]\d$/.test(s.startTime)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(s.endTime)||s.endTime<=s.startTime))throw new Error('Choose valid schedule titles and times.');
    if(changes.messages){
      // Messages are append-only: earlier messages stay as they are, new ones are the actor's own.
      const old=eventMessages(event);const next=changes.messages;
      if(next.length<old.length||old.some((m,i)=>next[i]?.id!==m.id||next[i]?.text!==m.text))throw new Error('Team messages cannot be changed or deleted.');
      if(next.slice(old.length).some(m=>m.userId!==actor.id||typeof m.text!=='string'||!m.text.trim()||m.text.length>1000))throw new Error('Write a message of up to 1000 characters.');
    }
    if(changes.status==='completed'){
      if((changes.endDate||event.endDate)>new Date().toLocaleDateString('en-CA'))throw new Error('The event cannot be completed before its end date.');
      const [orders,rentals,bookings]=await Promise.all([firstValueFrom(this.ordersFor(event.id)),firstValueFrom(this.rentalsFor(event.id)),firstValueFrom(this.bookingsFor(event.id))]);
      if(orders.some(o=>!['delivered','cancelled','rejected'].includes(o.orderStatus))||rentals.some(r=>!['completed','cancelled','rejected'].includes(r.rentalStatus))||bookings.some(b=>!['completed','cancelled','rejected'].includes(b.status)))throw new Error('Finish or cancel the linked requests before completing this event.');
    }
    if(this.auth.requireAccount(['customer']).id!==actor.id)throw new Error('The account changed. Please try again.');
    return firstValueFrom(this.http.put<EventItem>(`${this.url}/${event.id}`,{...changes,userId:event.userId}));
  }
  async invite(id:string,email:string,role:EventTeamMember['role']) {
    const e=await firstValueFrom(this.get(id));const actor=this.auth.requireAccount(['customer']);
    if(e.userId!==actor.id||!['planner','coordinator','finance'].includes(role))throw new Error('Only the event owner can manage the team.');
    const users=await firstValueFrom(this.list<AppUser>(`${environment.api.accounts}/users`,{email:email.trim().toLowerCase()}));
    const user=users.find(u=>u.email.toLowerCase()===email.trim().toLowerCase()&&u.role==='customer'&&u.status==='active');
    if(!user||user.id===actor.id)throw new Error('Choose another active customer account.');
    const members=eventMembers(e);if(members.some(m=>m.userId===user.id))throw new Error('This customer is already in the event team.');
    const saved = await firstValueFrom(this.update(id,{teamMembers:[...members,{userId:user.id,name:user.fullName,role,status:'invited'}]}));
    await this.deliverInvitation(saved, user, role, actor.id);
    return saved;
  }
  async resendInvitation(id: string, memberId: string): Promise<void> {
    const event = await firstValueFrom(this.get(id));
    const actor = this.auth.requireAccount(['customer']);
    if (event.userId !== actor.id) throw new Error('Only the event owner can manage the team.');
    const member = eventMembers(event).find(item => item.userId === memberId && item.status === 'invited');
    if (!member) throw new Error('This invitation is no longer pending.');
    const user = await firstValueFrom(this.http.get<AppUser>(`${environment.api.accounts}/users/${encodeURIComponent(memberId)}`));
    if (user.id !== memberId || user.role !== 'customer' || user.status !== 'active') throw new Error('Choose another active customer account.');
    await this.deliverInvitation(event, user, member.role, actor.id);
  }
  private async deliverInvitation(event: EventItem, user: AppUser, role: string, actorId: string): Promise<void> {
    const actor = this.auth.requireAccount(['customer']);
    if (actor.id !== actorId || event.userId !== actor.id) throw new Error('The account changed. Please try again.');
    if (!this.invitationEmail.configured) throw new InvitationDeliveryError(event, 'Invitation saved in the app. Email delivery is not configured yet.');
    try { await this.invitationEmail.send(user.email, user.fullName, event.name, actor.fullName, role); }
    catch { throw new InvitationDeliveryError(event, 'Invitation saved, but the email could not be sent. Use Resend email to try again.'); }
  }
  /** Adds a team message to the latest copy of the event, so messages sent at the same time are kept. */
  async postMessage(id:string,text:string) {
    const actor=this.auth.requireAccount(['customer']);const e=await firstValueFrom(this.get(id));
    const message:EventMessage={id:crypto.randomUUID(),userId:actor.id,name:actor.fullName||'Team member',text:text.trim().slice(0,1000),createdAt:new Date().toISOString()};
    return this.saveChanges(e,{messages:[...eventMessages(e),message]});
  }
  async acceptInvitation(id:string) {
    await this.auth.ready;const actor=this.auth.requireAccount(['customer']);const e=await firstValueFrom(this.http.get<EventItem>(`${this.url}/${encodeURIComponent(id)}`));
    const members=eventMembers(e);if(!members.some(m=>m.userId===actor.id&&m.status==='invited'))throw new Error('This invitation does not belong to your account.');
    if(this.auth.requireAccount(['customer']).id!==actor.id)throw new Error('The account changed. Please try again.');
    return firstValueFrom(this.http.put<EventItem>(`${this.url}/${encodeURIComponent(id)}`,{teamMembers:members.map(m=>m.userId===actor.id?{...m,status:'accepted'}:m)}));
  }

  remove(id: string): Observable<EventItem> {
    return this.get(id).pipe(switchMap(event => {
      if(event.userId!==this.auth.requireAccount(['customer']).id)throw new Error('Only the event owner can delete this event.');
      return from(Promise.all([firstValueFrom(this.ordersFor(id)),firstValueFrom(this.rentalsFor(id)),firstValueFrom(this.bookingsFor(id))])).pipe(switchMap(groups=>{if(groups.some(g=>g.length))throw new Error('This event has transaction history. Cancel it instead of deleting it.');return this.http.delete<EventItem>(`${this.url}/${id}`);}));
    }));
  }

  saveAiSession(session: Omit<AiSession, 'id'>): Observable<AiSession> { return this.aiHistory.save(session); }

  // Read-only lookups in other members' APIs.

  /** Active products whose name contains the text (case-insensitive). */
  searchProducts(text: string): Observable<ProductSummary[]> {
    return this.list<ProductSummary>(`${environment.api.marketplace}/products`, {
      name: text,
    }).pipe(map((list) => list.filter((p) => p.status === 'active')));
  }

  /** Active services, venues and catering whose name contains the text. */
  searchServices(text: string): Observable<ServiceSummary[]> {
    const params: Record<string, string> = text.trim() ? { name: text.trim() } : {};
    return this.list<ServiceSummary>(`${environment.api.services}/services`, params).pipe(
      map((list) => list.filter((x) => x.status === 'active')),
    );
  }

  getService(id: string): Observable<ServiceSummary> {
    return this.http.get<ServiceSummary>(`${environment.api.services}/services/${id}`);
  }

  listCompanies(): Observable<CompanySummary[]> {
    return this.list<CompanySummary>(`${environment.api.accounts}/companies`, {});
  }

  getProduct(id: string): Observable<ProductSummary> {
    return this.http.get<ProductSummary>(`${environment.api.marketplace}/products/${id}`);
  }

  private linked<T extends {eventId: string | null; userId?: string}>(url: string, eventId: string): Observable<T[]> {
    return this.get(eventId).pipe(switchMap(event => {
      const userId = event.userId;
      return this.list<T>(url,{eventId,userId}).pipe(map(items => items.filter(i => i.eventId === eventId && i.userId === userId)));
    }));
  }
  ordersFor(eventId: string): Observable<OrderSummary[]> { return this.linked(`${environment.api.checkout}/orders`,eventId); }
  bookingsFor(eventId: string): Observable<ApiBooking[]> { return this.linked(`${environment.api.services}/bookings`,eventId); }
  rentalsFor(eventId: string): Observable<RentalSummary[]> { return this.linked(`${environment.api.rentals}/rentals`,eventId); }
}

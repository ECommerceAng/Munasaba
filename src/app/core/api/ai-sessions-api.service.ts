import { newestFirst } from '@core/models/newest-first';
import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { catchError, from, map, of, switchMap, throwError, Observable } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { environment } from '../../../environments/environment';
import { AiSession } from '../../features/events/data-access/event.model';

const SELLER_TOOLS = [
  'seller-assistant',
  'image-enhancer',
  'condition-check',
  'dynamic-pricing',
  'inventory-tracking',
  'package-builder',
];
@Injectable({ providedIn: 'root' })
export class AiSessionsApiService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private url = `${environment.api.eventPlanning}/aiSessions`;
  private actor(feature: string) {
    if (feature === 'package-builder')
      return this.auth.requireAccount(['equipmentOwner', 'serviceProvider']);
    return this.auth.requireAccount(
      SELLER_TOOLS.includes(feature) ? ['equipmentOwner'] : ['customer'],
    );
  }
  save(session: Omit<AiSession, 'id'>): Observable<AiSession> {
    return from(this.auth.ready).pipe(
      switchMap(() => {
        const user = this.actor(session.featureType);
        if (session.userId !== user.id)
          throw new Error('This AI session does not belong to your account.');
        const event: Observable<{ userId: string } | null> = session.eventId
          ? this.http.get<{ userId: string }>(
              `${environment.api.eventPlanning}/events/${encodeURIComponent(session.eventId)}`,
            )
          : of(null);
        return event.pipe(
          switchMap((e) => {
            if (this.actor(session.featureType).id !== user.id)
              throw new Error('The account changed. Please try again.');
            if (e && (user.role !== 'customer' || e.userId !== user.id))
              throw new Error('Select your own event.');
            return this.http.post<AiSession>(this.url, session);
          }),
        );
      }),
    );
  }
  mine(feature: string) {
    return from(this.auth.ready).pipe(
      switchMap(() => {
        const userId = this.actor(feature).id;
        return this.http
          .get<AiSession[]>(this.url, { params: { userId, featureType: feature } })
          .pipe(
            map((items) => {
              if (this.actor(feature).id !== userId)
                throw new Error('The account changed. Please try again.');
              return newestFirst(items.filter((s) => s.userId === userId && s.featureType === feature))
                .slice(0, 10);
            }),
            catchError((e: HttpErrorResponse) => (e.status === 404 ? of([]) : throwError(() => e))),
          );
      }),
    );
  }
  forEvent(eventId: string): Observable<AiSession[]> {
    return from(this.auth.ready).pipe(switchMap(() => {
      const userId = this.auth.requireAccount(['customer']).id;
      const checkActor = () => {
        if (this.auth.requireAccount(['customer']).id !== userId)
          throw new Error('The account changed. Please try again.');
      };
      return this.http.get<{ userId: string }>(`${environment.api.eventPlanning}/events/${encodeURIComponent(eventId)}`).pipe(
        switchMap(event => {
          checkActor();
          if (event.userId !== userId) throw new Error('Select your own event.');
          return this.http.get<AiSession[]>(this.url, { params: { userId, eventId } }).pipe(
            catchError((error: HttpErrorResponse) => error.status === 404 ? of([] as AiSession[]) : throwError(() => error)),
            map(items => {
              checkActor();
              return newestFirst(items.filter(item => item.userId === userId && item.eventId === eventId));
            }),
          );
        }),
      );
    }));
  }
  getMine(id: string) {
    return from(this.auth.ready).pipe(
      switchMap(() => this.http.get<AiSession>(`${this.url}/${encodeURIComponent(id)}`)),
      map((session) => {
        if (session.userId !== this.actor(session.featureType).id)
          throw new Error('This AI session does not belong to your account.');
        return session;
      }),
    );
  }
}

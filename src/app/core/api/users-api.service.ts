import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AppUser } from '../models/user.model';

@Injectable({ providedIn: 'root' })
export class UsersApiService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.api.accounts}/users`;

  /** Finds the profile that belongs to a Firebase user (null if none). */
  getByFirebaseUid(uid: string): Observable<AppUser | null> {
    return this.http.get<AppUser[]>(this.url, { params: { firebaseUid: uid } }).pipe(
      // MockAPI filters by "contains", so keep only the exact match
      map((users) => users.find((u) => u.firebaseUid === uid) ?? null),
      // MockAPI answers 404 when a filter finds nothing
      catchError((err: HttpErrorResponse) =>
        err.status === 404 ? of(null) : throwError(() => err),
      ),
    );
  }

  create(user: Omit<AppUser, 'id'>): Observable<AppUser> {
    return this.http.post<AppUser>(this.url, user);
  }

  update(id: string, changes: Partial<AppUser>): Observable<AppUser> {
    return this.http.put<AppUser>(`${this.url}/${id}`, changes);
  }
}

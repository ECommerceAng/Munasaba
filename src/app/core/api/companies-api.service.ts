import { newestFirst } from '@core/models/newest-first';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Company } from '../models/user.model';

/** MockAPI answers 404 when a filter finds nothing -> treat it as an empty list. */
const emptyOn404 = <T>(err: HttpErrorResponse): Observable<T[]> =>
  err.status === 404 ? of([]) : throwError(() => err);

@Injectable({ providedIn: 'root' })
export class CompaniesApiService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.api.accounts}/companies`;

  /** Approved companies only (public listing). */
  getApproved(): Observable<Company[]> {
    return this.http.get<Company[]>(this.url, { params: { status: 'approved' } }).pipe(
      map((list) => newestFirst(list.filter((c) => c.status === 'approved'))),
      catchError(emptyOn404<Company>),
    );
  }

  getById(id: string): Observable<Company | null> {
    return this.http
      .get<Company>(`${this.url}/${id}`)
      .pipe(catchError((err: HttpErrorResponse) => (err.status === 404 ? of(null) : throwError(() => err))));
  }

  /** The company that belongs to a user (users.id). */
  getByOwner(ownerId: string): Observable<Company | null> {
    return this.http.get<Company[]>(this.url, { params: { ownerId } }).pipe(
      map((list) => list.find((c) => c.ownerId === ownerId && c.status === 'approved') ?? list.find((c) => c.ownerId === ownerId) ?? null),
      catchError((err: HttpErrorResponse) => (err.status === 404 ? of(null) : throwError(() => err))),
    );
  }

  create(company: Omit<Company, 'id'>): Observable<Company> {
    return this.http.post<Company>(this.url, company);
  }

  update(id: string, changes: Partial<Company>): Observable<Company> {
    return this.http.put<Company>(`${this.url}/${id}`, changes);
  }

  /** All companies, any status (admin). */
  list(): Observable<Company[]> {
    return this.http.get<Company[]>(this.url).pipe(catchError(emptyOn404<Company>));
  }

  remove(id: string): Observable<Company> {
    return this.http.delete<Company>(`${this.url}/${id}`);
  }

  setStatus(id: string, status: Company['status']): Observable<Company> {
    return this.update(id, { status });
  }
}

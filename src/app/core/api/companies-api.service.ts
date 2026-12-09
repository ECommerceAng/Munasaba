import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';

import { environment } from '../../../environments/environment';
import { Company } from '../models/user.model';

@Injectable({ providedIn: 'root' })
export class CompaniesApiService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.api.accounts}/companies`;

  list(): Observable<Company[]> {
    return this.http.get<Company[]>(this.url);
  }

  getByOwner(ownerId: string): Observable<Company[]> {
    return this.http.get<Company[]>(this.url, { params: { ownerId } }).pipe(
      // MockAPI filters by substring; keep only the exact owner ID.
      map((companies) => companies.filter((company) => company.ownerId === ownerId)),
      catchError((error: HttpErrorResponse) => error.status === 404 ? of([]) : throwError(() => error)),
    );
  }

  get(id: string): Observable<Company> {
    return this.http.get<Company>(`${this.url}/${encodeURIComponent(id)}`);
  }

  create(company: Omit<Company, 'id'>): Observable<Company> {
    return this.http.post<Company>(this.url, company);
  }

  update(id: string, changes: Partial<Company>): Observable<Company> {
    return this.http.put<Company>(`${this.url}/${encodeURIComponent(id)}`, changes);
  }

  remove(id: string): Observable<Company> {
    return this.http.delete<Company>(`${this.url}/${encodeURIComponent(id)}`);
  }

  setStatus(id: string, status: 'approved' | 'suspended'): Observable<Company> {
    return this.update(id, { status });
  }
}

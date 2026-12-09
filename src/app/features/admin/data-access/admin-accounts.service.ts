import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { UsersApiService } from '@core/api/users-api.service';
import { AppUser, Company } from '@core/models/user.model';
import { environment } from '../../../../environments/environment';

/** Admin-only operations; shared authentication APIs remain unchanged. */
@Injectable({ providedIn: 'root' })
export class AdminUsersApiService {
  private readonly http = inject(HttpClient);
  private readonly users = inject(UsersApiService);
  private readonly url = `${environment.api.accounts}/users`;
  list() { return this.http.get<AppUser[]>(this.url); }
  get(id: string) { return this.http.get<AppUser>(`${this.url}/${encodeURIComponent(id)}`); }
  remove(id: string) { return this.http.delete<AppUser>(`${this.url}/${encodeURIComponent(id)}`); }
  create(user: Omit<AppUser, 'id'>) { return this.users.create(user); }
  update(id: string, changes: Partial<AppUser>) { return this.users.update(id, changes); }
}

@Injectable({ providedIn: 'root' })
export class AdminCompaniesApiService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.api.accounts}/companies`;
  list() { return this.http.get<Company[]>(this.url); }
  create(company: Omit<Company, 'id'>) { return this.http.post<Company>(this.url, company); }
  update(id: string, changes: Partial<Company>) {
    return this.http.put<Company>(`${this.url}/${encodeURIComponent(id)}`, changes);
  }
  remove(id: string) { return this.http.delete<Company>(`${this.url}/${encodeURIComponent(id)}`); }
  setStatus(id: string, status: 'approved' | 'suspended') { return this.update(id, { status }); }
}

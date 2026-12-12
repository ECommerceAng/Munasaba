import { defer } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { CompaniesApiService } from '@core/api/companies-api.service';
import { UsersApiService } from '@core/api/users-api.service';
import { AppUser, Company } from '@core/models/user.model';
import { environment } from '../../../../environments/environment';

/** Admin-only operations; shared authentication APIs remain unchanged. */
@Injectable({ providedIn: 'root' })
export class AdminUsersApiService {
  private readonly http = inject(HttpClient);
  private readonly users = inject(UsersApiService);
  private readonly url = `${environment.api.accounts}/users`;
  private readonly auth = inject(AuthService);
  createCustomer(data: { fullName: string; email: string; phone: string }) {
    return defer(() => this.auth.createCustomer(data));
  }
  list() { return this.http.get<AppUser[]>(this.url); }
  get(id: string) { return this.http.get<AppUser>(`${this.url}/${encodeURIComponent(id)}`); }
  remove(id: string) { return this.http.delete<AppUser>(`${this.url}/${encodeURIComponent(id)}`); }
  create(user: Omit<AppUser, 'id'>) { return this.users.create(user); }
  update(id: string, changes: Partial<AppUser>) { return this.users.update(id, changes); }
}

@Injectable({ providedIn: 'root' })
export class AdminCompaniesApiService {
  private readonly companies = inject(CompaniesApiService);
  list() { return this.companies.list(); }
  create(company: Omit<Company, 'id'>) { return this.companies.create(company); }
  update(id: string, changes: Partial<Company>) { return this.companies.update(id, changes); }
  remove(id: string) { return this.companies.remove(id); }
  setStatus(id: string, status: 'approved' | 'suspended') { return this.companies.setStatus(id, status); }
}

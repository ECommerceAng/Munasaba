import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, catchError, of, throwError } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { environment } from '../../../environments/environment';
export interface ContactMessage {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}
@Injectable({ providedIn: 'root' })
export class ContactMessagesService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);
  private url = environment.api.admin + '/notifications';
  submit(input: { name: string; email: string; subject: string; message: string }) {
    if (
      !input.name.trim() ||
      !input.subject.trim() ||
      input.message.trim().length < 10 ||
      !/^\S+@\S+\.\S+$/.test(input.email)
    )
      throw new Error('Complete the required contact fields.');
    return firstValueFrom(
      this.http.post<ContactMessage>(this.url, {
        userId: 'platform-support',
        type: 'support-message',
        title: input.subject.trim().slice(0, 160),
        message: JSON.stringify({
          name: input.name.trim().slice(0, 100),
          email: input.email.trim().slice(0, 200),
          text: input.message.trim().slice(0, 4000),
        }),
        isRead: false,
        createdAt: new Date().toISOString(),
        relatedEntityType: 'contact',
        relatedEntityId: null,
      }),
    );
  }
  async inbox() {
    await this.auth.ready;
    this.auth.requireAccount(['admin']);
    const rows = await firstValueFrom(
      this.http
        .get<ContactMessage[]>(this.url, {
          params: { userId: 'platform-support', type: 'support-message' },
        })
        .pipe(catchError((e) => (e.status === 404 ? of([]) : throwError(() => e)))),
    );
    return rows
      .filter((r) => r.userId === 'platform-support' && r.type === 'support-message')
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }
  async read(id: string) {
    this.auth.requireAccount(['admin']);
    const message = (await this.inbox()).find((m) => m.id === id);
    if (!message) throw new Error('This message is unavailable.');
    return firstValueFrom(this.http.put(this.url + '/' + encodeURIComponent(id), { isRead: true }));
  }
}

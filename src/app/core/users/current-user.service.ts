import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from '../auth/auth.service';

/** Show this when id() returns null for a signed-in user. */
export const NO_PROFILE =
  'Your profile is not set up yet. Please contact support or register again.';

/**
 * Finds the signed-in user's record in the users API (member 01).
 * Read-only: creating the profile is the Register flow's job.
 * Other APIs store users.id (e.g. events.userId), never the Firebase uid.
 */
@Injectable({ providedIn: 'root' })
export class CurrentUserService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private cache?: { uid: string; id: Promise<string | null> };

  /** users.id of the signed-in user; null when signed out or no profile exists yet. */
  async id(): Promise<string | null> {
    await this.auth.ready;
    const uid = this.auth.firebaseUser()?.uid;
    if (!uid) return null;
    if (this.cache?.uid !== uid) {
      const id = firstValueFrom(
        this.http.get<{ id: string; firebaseUid: string }[]>(`${environment.api.accounts}/users`, {
          params: { firebaseUid: uid },
        }),
      )
        // MockAPI filters match substrings, so check the uid exactly.
        .then((users) => users.find((u) => u.firebaseUid === uid)?.id ?? null)
        .catch((err: HttpErrorResponse) => {
          if (err.status === 404) return null; // MockAPI: no match is 404, not []
          this.cache = undefined; // retry on the next call
          throw err;
        });
      this.cache = { uid, id };
    }
    return this.cache.id;
  }
}

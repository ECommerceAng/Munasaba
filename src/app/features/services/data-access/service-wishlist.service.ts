import { inject, Injectable } from '@angular/core';
import { AuthService } from '@core/auth/auth.service';
import { MemberFiveDataService } from './member-five-data.service';
@Injectable({ providedIn: 'root' })
export class ServiceWishlistService {
  private auth = inject(AuthService);
  private data = inject(MemberFiveDataService);
  ids(): string[] {
    return (this.auth.profile()?.wishlist || [])
      .filter(
        (v): v is { targetType: 'service'; targetId: string } =>
          !!v &&
          typeof v === 'object' &&
          (v as { targetType?: string }).targetType === 'service' &&
          typeof (v as { targetId?: string }).targetId === 'string',
      )
      .map((v) => v.targetId);
  }
  async toggle(id: string) {
    this.auth.requireAccount(['customer']);
    if (this.ids().includes(id)) {
      await this.remove(id);
      return;
    }
    await this.data.getOffering(id);
    await this.auth.updateProfile({
      wishlist: [...(this.auth.profile()?.wishlist || []), { targetType: 'service', targetId: id }],
    });
  }
  async remove(id: string) {
    this.auth.requireAccount(['customer']);
    await this.auth.updateProfile({
      wishlist: (this.auth.profile()?.wishlist || []).filter(
        (v) =>
          !(
            v &&
            typeof v === 'object' &&
            (v as { targetType?: string }).targetType === 'service' &&
            (v as { targetId?: string }).targetId === id
          ),
      ),
    });
  }
}

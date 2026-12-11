import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { joMobileValidator, normalizeJoMobile } from '@shared/validators/phone.validator';
import { AuthService } from '@core/auth/auth.service';
import { Address } from '@core/models/user.model';
import { ConfirmationService } from '@shared/components/confirmation-dialog/confirmation.service';

/** Addresses are stored inside the user (users.addresses) and saved with PUT /users/:id. */
@Component({
  selector: 'app-addresses',
  standalone: false,
  templateUrl: './addresses.html',
  styleUrl: '../account-page.scss',
})
export class Addresses {
  private readonly auth = inject(AuthService);
  private readonly confirmation = inject(ConfirmationService);

  protected readonly addresses = computed(() => this.auth.profile()?.addresses ?? []);
  protected readonly editingId = signal<string | null>(null); // 'new' when adding
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  protected readonly form = inject(FormBuilder).nonNullable.group({
    label: ['Home', Validators.required],
    city: ['', Validators.required],
    street: ['', Validators.required],
    details: [''],
    phone: [this.auth.profile()?.phone ?? '', joMobileValidator],
    isDefault: [false],
  });

  startAdd(): void {
    this.form.reset({ label: 'Home', phone: this.auth.profile()?.phone ?? '', isDefault: !this.addresses().length });
    this.editingId.set('new');
  }

  startEdit(address: Address): void {
    this.form.reset({ ...address });
    this.editingId.set(address.id);
  }

  cancel(): void {
    this.editingId.set(null);
  }

  async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    const id = this.editingId() === 'new' ? Date.now().toString() : this.editingId()!;
    let list = this.addresses().filter((a) => a.id !== id);
    const updated: Address = { id, ...value, phone: normalizeJoMobile(value.phone) ?? '' };
    if (updated.isDefault) list = list.map((a) => ({ ...a, isDefault: false }));
    // keep the original order when editing
    const index = this.addresses().findIndex((a) => a.id === id);
    index >= 0 ? list.splice(index, 0, updated) : list.push(updated);

    if (await this.persist(list)) this.editingId.set(null);
  }

  async remove(address: Address): Promise<void> {
    if (!(await this.confirmation.confirm({ title: `Delete “${address.label}” address?`, message: 'This saved address will be removed from your account.', confirmLabel: 'Delete', tone: 'danger' }))) return;
    let list = this.addresses().filter((a) => a.id !== address.id);
    if (address.isDefault && list.length) list = list.map((a, i) => ({ ...a, isDefault: i === 0 }));
    await this.persist(list);
  }

  async makeDefault(address: Address): Promise<void> {
    await this.persist(this.addresses().map((a) => ({ ...a, isDefault: a.id === address.id })));
  }

  private async persist(addresses: Address[]): Promise<boolean> {
    this.saving.set(true);
    this.error.set('');
    try {
      await this.auth.updateProfile({ addresses });
      return true;
    } catch {
      this.error.set('Could not save. Please try again.');
      return false;
    } finally {
      this.saving.set(false);
    }
  }
}

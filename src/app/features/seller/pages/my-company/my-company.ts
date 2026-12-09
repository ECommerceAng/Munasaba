import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { CompaniesApiService } from '@core/api/companies-api.service';
import { AuthService } from '@core/auth/auth.service';
import { Company } from '@core/models/user.model';

/** Supplier creates / edits their own company (companies.ownerId = users.id). */
@Component({
  selector: 'app-my-company',
  standalone: false,
  templateUrl: './my-company.html',
  styleUrl: '../seller-page.scss',
})
export class MyCompany implements OnInit {
  private readonly api = inject(CompaniesApiService);
  private readonly auth = inject(AuthService);

  protected readonly company = signal<Company | null>(null);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly message = signal('');
  protected readonly error = signal('');

  protected readonly form = inject(FormBuilder).nonNullable.group({
    name: ['', Validators.required],
    businessType: [this.auth.profile()?.role === 'serviceProvider' ? 'serviceProvider' : 'equipmentOwner'],
    description: ['', [Validators.required, Validators.minLength(20)]],
    email: [this.auth.profile()?.email ?? '', [Validators.required, Validators.email]],
    phone: [this.auth.profile()?.phone ?? '', Validators.required],
    city: ['', Validators.required],
    address: [''],
    open: ['09:00'],
    close: ['17:00'],
    logo: [''],
    coverImage: [''],
    gallery: [''], // one image URL per line
  });

  async ngOnInit(): Promise<void> {
    try {
      const company = await firstValueFrom(this.api.getByOwner(this.auth.profile()!.id));
      if (company) this.fill(company);
    } catch {
      this.error.set('Could not load your company.');
    } finally {
      this.loading.set(false);
    }
  }

  async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const data = {
      name: v.name,
      businessType: v.businessType,
      description: v.description,
      email: v.email,
      phone: v.phone,
      location: { city: v.city, address: v.address },
      businessHours: { open: v.open, close: v.close },
      logo: v.logo,
      coverImage: v.coverImage,
      gallery: v.gallery.split('\n').map((s) => s.trim()).filter(Boolean),
    };

    this.saving.set(true);
    this.message.set('');
    this.error.set('');
    try {
      const existing = this.company();
      let saved: Company;
      if (existing) {
        // A rejected company goes back to review after the owner fixes it
        const resubmit = existing.status === 'rejected';
        saved = await firstValueFrom(
          this.api.update(existing.id, {
            ...existing,
            ...data,
            ...(resubmit ? { status: 'pending' as const, rejectionReason: null } : {}),
          }),
        );
        this.message.set(resubmit ? 'Saved and sent for review again.' : 'Company saved.');
      } else {
        saved = await firstValueFrom(
          this.api.create({
            ...data,
            ownerId: this.auth.profile()!.id,
            status: 'pending',
            documents: [],
            rejectionReason: null,
            createdAt: new Date().toISOString(),
          }),
        );
        this.message.set('Company created and sent for review.');
      }
      this.fill(saved);
    } catch {
      this.error.set('Could not save. Please try again.');
    } finally {
      this.saving.set(false);
    }
  }

  private fill(c: Company): void {
    this.company.set(c);
    this.form.reset({
      name: c.name,
      businessType: c.businessType,
      description: c.description,
      email: c.email,
      phone: c.phone,
      city: c.location?.city ?? '',
      address: c.location?.address ?? '',
      open: c.businessHours?.open ?? '',
      close: c.businessHours?.close ?? '',
      logo: c.logo,
      coverImage: c.coverImage,
      gallery: (c.gallery ?? []).join('\n'),
    });
  }
}

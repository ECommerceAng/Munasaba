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
  protected readonly companyStep = signal(0);
  protected readonly companySteps = ['Business details', 'Contact & location', 'Public profile'] as const;
  private readonly api = inject(CompaniesApiService);
  private readonly auth = inject(AuthService);

  protected readonly company = signal<Company | null>(null);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly message = signal('');
  protected readonly error = signal('');
  protected readonly formHasErrors = signal(false);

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
      await this.auth.ready;
      const user = this.auth.requireAccount(['equipmentOwner','serviceProvider'], true);
      const company = await firstValueFrom(this.api.getByOwner(user.id));
      if (company) this.fill(company);
    } catch {
      this.error.set('Could not load your company.');
    } finally {
      this.loading.set(false);
    }
  }

  async save(): Promise<void> {
    if (this.saving()) return;
    if (this.companyStep() !== this.companySteps.length - 1) return;
    if (this.form.invalid) {
      this.formHasErrors.set(true);
      this.form.markAllAsTouched();
      return;
    }
    this.formHasErrors.set(false);
    const v = this.form.getRawValue();
    const data = {
      name: v.name,
      businessType: this.auth.profile()?.role === 'serviceProvider' ? 'serviceProvider' : 'equipmentOwner',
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
      const user = this.auth.requireAccount(['equipmentOwner','serviceProvider'],true);
      const existing = this.company();
      let saved: Company;
      if (existing) {
        // A rejected company goes back to review after the owner fixes it
        const latest = await firstValueFrom(this.api.getById(existing.id));
        if (!latest || latest.ownerId !== user.id || latest.status === 'suspended' || this.auth.profile()?.id !== user.id) throw new Error('This company cannot be edited by your account.');
        const resubmit = latest.status === 'rejected';
        saved = await firstValueFrom(
          this.api.update(existing.id, {
            ...data,
            ...(resubmit ? { status: 'pending' as const, rejectionReason: null } : {}),
          }),
        );
        this.message.set(resubmit ? 'Saved and sent for review again.' : 'Company saved.');
      } else {
        if (await firstValueFrom(this.api.getByOwner(user.id))) throw new Error('A company already exists for your account. Reload the page.');
        if (this.auth.profile()?.id !== user.id) throw new Error('The account changed.');
        saved = await firstValueFrom(
          this.api.create({
            ...data,
            ownerId: user.id,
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

  nextCompanyStep(): void {
    this.error.set('');
    const requiredByStep = [
      ['name', 'description'],
      ['email', 'phone', 'city'],
      [],
    ][this.companyStep()] ?? [];
    for (const name of requiredByStep) {
      const control = this.form.get(name);
      control?.markAsTouched();
      if (control?.invalid) {
        this.formHasErrors.set(true);
        this.error.set('Complete the required fields in this step to continue.');
        document.querySelector('#company-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    this.formHasErrors.set(false);
    this.companyStep.update(step => Math.min(step + 1, this.companySteps.length - 1));
    document.querySelector('#company-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  previousCompanyStep(): void {
    this.error.set('');
    this.companyStep.update(step => Math.max(step - 1, 0));
    document.querySelector('#company-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  goToCompanyStep(step: number): void {
    if (step > this.companyStep() || this.saving()) return;
    this.companyStep.set(step);
    this.error.set('');
  }

  companySectionVisible(step: number): boolean {
    return step <= this.companyStep();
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

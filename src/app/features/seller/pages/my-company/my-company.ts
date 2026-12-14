import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { CompaniesApiService } from '@core/api/companies-api.service';
import { AuthService } from '@core/auth/auth.service';
import { Company } from '@core/models/user.model';
import { LanguageService } from '@core/i18n/language.service';
import { ConfirmationService } from '@shared/components/confirmation-dialog/confirmation.service';
import { SAMPLE_COMPANY_GALLERY } from '@core/models/company-gallery';
import {
  CompanyGalleryService,
  LOCAL_GALLERY_BUDGET,
  MAX_GALLERY_PHOTOS,
  validateGallerySelection,
} from '../../data-access/company-gallery.service';

/** Supplier creates / edits their own company (companies.ownerId = users.id). */
@Component({
  selector: 'app-my-company',
  standalone: false,
  templateUrl: './my-company.html',
  styleUrls: ['../seller-page.scss', './my-company.scss'],
})
export class MyCompany implements OnInit {
  protected readonly companyStep = signal(0);
  protected readonly companySteps = ['Business details', 'Contact & location', 'Public profile'] as const;
  private readonly api = inject(CompaniesApiService);
  private readonly auth = inject(AuthService);
  private readonly galleryApi = inject(CompanyGalleryService);
  private readonly confirmation = inject(ConfirmationService);
  private readonly language = inject(LanguageService);

  protected readonly company = signal<Company | null>(null);
  protected readonly loading = signal(true);
  protected readonly saving = signal(false);
  protected readonly message = signal('');
  protected readonly error = signal('');
  protected readonly formHasErrors = signal(false);

  /** Gallery is saved on its own (upload / delete / reorder), separate from the wizard form. */
  protected readonly maxGalleryPhotos = MAX_GALLERY_PHOTOS;
  protected readonly samplePhotos = SAMPLE_COMPANY_GALLERY;
  protected readonly galleryBusy = signal(false);
  protected readonly galleryProgress = signal('');
  protected readonly galleryMessage = signal('');
  protected readonly galleryError = signal('');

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
            gallery: [],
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
    });
  }

  protected gallery(): string[] {
    return this.company()?.gallery ?? [];
  }

  async addGalleryPhotos(input: HTMLInputElement): Promise<void> {
    const files = Array.from(input.files ?? []);
    input.value = '';
    const company = this.company();
    if (!company || !files.length || this.galleryBusy()) return;
    this.galleryMessage.set('');
    this.galleryError.set('');
    try {
      validateGallerySelection(files, this.gallery().length);
    } catch (error) {
      this.galleryError.set((error as Error).message);
      return;
    }
    this.galleryBusy.set(true);
    const added: string[] = [];
    try {
      for (const [index, file] of files.entries()) {
        this.galleryProgress.set(`${index + 1} / ${files.length}`);
        // Room left in the MockAPI record if this photo has to be stored locally.
        const used = JSON.stringify({ ...company, gallery: [...this.gallery(), ...added] }).length;
        const room = Math.floor((LOCAL_GALLERY_BUDGET - used) / (files.length - index));
        added.push(await this.galleryApi.upload(company.id, file, Math.min(room, 60_000)));
      }
    } catch (error) {
      this.galleryError.set((error as Error).message || 'companies.galleryUploadError');
    } finally {
      this.galleryProgress.set('');
    }
    // Save whatever uploaded, even if a later file failed.
    if (added.length) await this.saveGallery([...this.gallery(), ...added], 'companies.galleryAdded');
    this.galleryBusy.set(false);
  }

  async removeGalleryPhoto(index: number): Promise<void> {
    if (this.galleryBusy()) return;
    const ok = await this.confirmation.confirm({
      title: this.language.translate('companies.galleryDeleteTitle'),
      message: this.language.translate('companies.galleryDeleteText'),
      confirmLabel: this.language.translate('companies.galleryDelete'),
      tone: 'danger',
    });
    if (!ok) return;
    this.galleryBusy.set(true);
    await this.saveGallery(this.gallery().filter((_, i) => i !== index), 'companies.galleryDeleted');
    this.galleryBusy.set(false);
  }

  async moveGalleryPhoto(index: number, step: -1 | 1): Promise<void> {
    const list = [...this.gallery()];
    const target = index + step;
    if (this.galleryBusy() || target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    this.galleryBusy.set(true);
    await this.saveGallery(list, 'companies.gallerySaved');
    this.galleryBusy.set(false);
  }

  /** Saves only the gallery field, so unsaved wizard edits and the company status are untouched. */
  private async saveGallery(gallery: string[], success: string): Promise<void> {
    const company = this.company();
    if (!company) return;
    this.galleryMessage.set('');
    try {
      const user = this.auth.requireAccount(['equipmentOwner', 'serviceProvider'], true);
      const latest = await firstValueFrom(this.api.getById(company.id));
      if (!latest || latest.ownerId !== user.id || latest.status === 'suspended')
        throw new Error('This company cannot be edited by your account.');
      const saved = await firstValueFrom(this.api.update(company.id, { gallery }));
      this.company.set({ ...company, gallery: saved.gallery ?? gallery });
      this.galleryMessage.set(success);
    } catch {
      this.galleryError.set('companies.gallerySaveError');
    }
  }
}

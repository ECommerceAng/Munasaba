import { CommonModule } from '@angular/common';
import { SharedModule } from '@shared/shared-module';
import { Component, computed, inject, input } from '@angular/core';
import { Rental, RentalContractSnapshot, RENTAL_TERMS } from '../data-access/rental-api.models';
import { RentalLanguageService } from '../rental-language.service';
import { RentalTranslatePipe } from '../rental-translate.pipe';

@Component({
  selector: 'app-rental-agreement-document',
  standalone: true,
  imports: [CommonModule, SharedModule, RentalTranslatePipe],
  templateUrl: './rental-agreement-document.html',
  styleUrl: './rental-agreement-document.scss',
})
export class RentalAgreementDocument {
  readonly rental = input.required<Rental>();
  readonly allowDraftPrint = input(false);
  protected readonly locale = inject(RentalLanguageService);
  private readonly dateTimeFormat = computed(() => new Intl.DateTimeFormat(
    this.locale.language() === 'ar' ? 'ar-JO' : 'en',
    { dateStyle: 'medium', timeStyle: 'medium' },
  ));

  protected formatTimestamp(value: string): string {
    const timestamp = new Date(value);
    return Number.isNaN(timestamp.getTime()) ? value : this.dateTimeFormat().format(timestamp);
  }

  protected readonly snapshot = computed(() => {
    const rental = this.rental();
    return rental.contract.snapshot ?? {
      rentalNumber: rental.rentalNumber,
      customer: { id: rental.userId, name: String(rental.deliveryAddress['contactName'] ?? 'Customer') },
      company: { id: rental.companyId, name: 'Equipment company' },
      items: rental.items,
      startDate: rental.startDate,
      endDate: rental.endDate,
      rentalDays: rental.rentalDays,
      rentalCost: rental.rentalCost,
      deliveryFee: rental.deliveryFee,
      securityDeposit: rental.securityDeposit,
      totalPrice: rental.totalPrice,
      deliveryAddress: {
        city: rental.deliveryAddress.city,
        address: String(rental.deliveryAddress['streetAddress'] ?? ''),
      },
      terms: [...RENTAL_TERMS],
    } satisfies RentalContractSnapshot;
  });
  protected readonly signed = computed(() => {
    const contract = this.rental().contract;
    return !!contract.customerSignature && !!contract.companySignature && contract.status === 'signed';
  });
  protected readonly stateLabel = computed(() => {
    const contract = this.rental().contract;
    if (contract.status === 'rejected') return 'Agreement rejected';
    if (this.signed()) return 'Signed by both parties';
    if (this.allowDraftPrint() && !contract.customerSignature) return 'Unsigned agreement preview';
    return contract.customerSignature ? 'Waiting for company review and signature.' : 'Waiting for customer signature.';
  });
  protected readonly lateFee = computed(() => Math.max(0, this.rental().totalPrice - this.snapshot().totalPrice));

  protected printAgreement(): void {
    if (!this.signed() && !this.allowDraftPrint()) return;
    const documentId = `rental-agreement-document-${this.rental().id || 'preview'}`;
    const documentElement = window.document.getElementById(documentId);
    if (!documentElement) return;
    documentElement.setAttribute('data-rental-print-target', 'true');
    const originalTitle = document.title;
    document.title = this.allowDraftPrint()
      ? 'Rental Agreement Preview'
      : `Rental Agreement - ${this.rental().rentalNumber}`;
    document.body.classList.add('rental-agreement-printing');
    const cleanup = () => {
      document.body.classList.remove('rental-agreement-printing');
      documentElement.removeAttribute('data-rental-print-target');
      document.title = originalTitle;
    };
    window.addEventListener('afterprint', cleanup, { once: true });
    window.print();
    window.setTimeout(cleanup, 3000);
  }
}

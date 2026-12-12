import { Component, EventEmitter, Input, Output } from '@angular/core';
import { EquipmentOffer } from '../data-access/equipment-ai.models';
import { getProductImage } from '../../marketplace/data-access/marketplace.models';

@Component({
  selector: 'app-equipment-match-card',
  standalone: false,
  templateUrl: './equipment-match-card.html',
})
export class EquipmentMatchCard {
  @Input({ required: true }) offer!: EquipmentOffer;
  @Input() busy = false;
  @Input() comparison = false;
  @Input() eventId: string | null = null;
  @Input() dates = { startDate: '', endDate: '' };
  @Output() add = new EventEmitter<EquipmentOffer>();
  @Output() requirement = new EventEmitter<EquipmentOffer>();
  image = getProductImage;
  details(value: ProductDetails): string {
    if (typeof value === 'string') return value;
    if (!value || typeof value !== 'object') return '';
    return Object.entries(value)
      .filter(([key]) => !key.startsWith('_'))
      .slice(0, 10)
      .map(([key, item]) => `${key}: ${typeof item === 'object' ? JSON.stringify(item) : item}`)
      .join(' · ');
  }
}

type ProductDetails = Record<string, unknown> | string | undefined;

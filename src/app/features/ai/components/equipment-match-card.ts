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
  @Input() eventId: string | null = null;
  @Input() dates = { startDate: '', endDate: '' };
  @Output() add = new EventEmitter<EquipmentOffer>();
  @Output() requirement = new EventEmitter<EquipmentOffer>();
  image = getProductImage;
}

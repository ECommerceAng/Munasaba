import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, signal } from '@angular/core';
import * as QRCode from 'qrcode';

const random = (i: number) => {
  const value = Math.sin(i * 124.71 + 4.35) * 43758.5453;
  return value - Math.floor(value);
};

@Component({
  selector: 'app-equipment-qr-label',
  standalone: false,
  templateUrl: './equipment-qr-label.html',
  styleUrl: './equipment-qr-label.scss',
})
export class EquipmentQrLabel implements OnChanges {
  @Input({ required: true }) qr = '';
  @Input({ required: true }) productName = '';
  @Input() code = '';
  @Input() trackingUrl = '';
  @Input() preparing = false;
  @Output() generatePdf = new EventEmitter<void>();
  readonly showQr = signal(false);
  readonly bloom = signal(false);
  readonly breeze = signal(true);
  readonly tone = signal('rose');
  readonly petals = Array.from({ length: 16 }, (_, i) => ({
    left: 10 + ((i * 37) % 82),
    delay: -(i * 0.73),
    duration: 5 + (i % 4),
  }));
  readonly colors = [
    { value: 'rose', label: 'Pink blossoms' },
    { value: 'lilac', label: 'Lilac blossoms' },
    { value: 'burgundy', label: 'Burgundy' },
    { value: 'peach', label: 'Peach blossoms' },
    { value: 'blue', label: 'Blue' },
  ];
  readonly modules = signal<{ x: number; y: number; dx: number; dy: number; delay: number }[]>([]);

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['code'] || changes['productName'] || !this.qr) this.showQr.set(false);
    if (!changes['qr'] && !changes['trackingUrl']) return;
    this.modules.set([]);
    if (!this.qr || !this.trackingUrl) return;
    // Decorative transition only. The PNG supplied by the tracking service remains
    // the scannable image and the original download.
    try {
      const matrix = QRCode.create(this.trackingUrl, { errorCorrectionLevel: 'M' }).modules;
      const step = 100 / (matrix.size + 8);
      const dark: { x: number; y: number }[] = [];
      for (let y = 0; y < matrix.size; y++) {
        for (let x = 0; x < matrix.size; x++) {
          if (matrix.get(y, x)) dark.push({ x: (x + 4.5) * step, y: (y + 4.5) * step });
        }
      }
      const stride = Math.max(1, Math.ceil(dark.length / 108));
      this.modules.set(dark.filter((_, i) => i % stride === 0).map(({ x, y }, i) => ({
        x, y, dx: 45 * (random(i + 150) - .5) + (50 - x) * .57,
        dy: -16 + 28 * random(i + 37) + (35 - y) * .49,
        delay: random(i + 300) * 190,
      })));
    } catch { /* The QR image can still be shown without decoration. */ }
  }
}

import { Component, EventEmitter, Input, Output, signal } from '@angular/core';

interface TreeVoxel {
  top: string;
  left: string;
  right: string;
  shade: number;
}

// A small isometric illustration built locally from cubes; no model or image download.
function treeVoxels(): { bark: TreeVoxel[]; flowers: TreeVoxel[] } {
  const bark: TreeVoxel[] = [];
  const flowers: TreeVoxel[] = [];
  const point = (x: number, z: number, h: number) =>
    `${210 + (x - z) * 6},${294 + (x + z) * 2.6 - h * 5.3}`;
  const cube = (x: number, z: number, h: number, size: number): TreeVoxel => {
    const a = point(x, z, h + size);
    const b = point(x + size, z, h + size);
    const c = point(x + size, z + size, h + size);
    const d = point(x, z + size, h + size);
    return {
      top: `${a} ${b} ${c} ${d}`,
      left: `${d} ${c} ${point(x + size, z + size, h)} ${point(x, z + size, h)}`,
      right: `${b} ${c} ${point(x + size, z + size, h)} ${point(x + size, z, h)}`,
      shade: Math.abs(Math.round(x * 13 + z * 7 + h * 3)) % 4,
    };
  };
  const branch = (from: number[], to: number[], width: number) => {
    const steps = Math.ceil(Math.hypot(...to.map((value, i) => value - from[i])) * 1.5);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      bark.push(
        cube(
          from[0] + (to[0] - from[0]) * t,
          from[1] + (to[1] - from[1]) * t,
          from[2] + (to[2] - from[2]) * t,
          width * (1 - t * 0.35),
        ),
      );
    }
  };
  // Exposed roots, curved trunk, and spreading branches.
  for (const root of [
    [-5, -1, 0],
    [4, 3, 0],
    [-1, 5, 0],
    [2, -4, 0],
  ]) {
    branch(root, [-1, 0, 5], 1.3);
  }
  branch([-1, 0, 1], [-3, 0, 12], 2);
  branch([-3, 0, 11], [0, 0, 22], 1.7);
  branch([0, 0, 21], [3, -1, 30], 1.5);
  branch([-2, 0, 14], [-8, 1, 24], 1.4);
  branch([-1, 0, 18], [5, 5, 26], 1.3);
  branch([0, 0, 20], [0, -7, 28], 1.1);
  const clusters = [
    [-7, 1, 24, 8],
    [1, -5, 29, 9],
    [6, 3, 27, 8],
    [-2, 5, 27, 8],
  ];
  const locations: { x: number; z: number; h: number }[] = [];
  for (let x = -16; x <= 16; x += 1.8) {
    for (let z = -14; z <= 14; z += 1.8) {
      for (let h = 17; h <= 38; h += 1.8) {
        const inside = clusters.some(
          ([cx, cz, ch, r]) =>
            ((x - cx) / r) ** 2 + ((z - cz) / r) ** 2 + ((h - ch) / (r * 0.65)) ** 2 < 1,
        );
        const noise = Math.abs(Math.sin(x * 71.3 + z * 49.7 + h * 13.1));
        if (inside && noise > 0.4)
          locations.push({
            x: x + Math.sin(h + z) * 0.45,
            z: z + Math.cos(x + h) * 0.45,
            h: h + Math.sin(x + z) * 0.6,
          });
      }
    }
  }
  locations.sort((a, b) => a.x + a.z + a.h - (b.x + b.z + b.h));
  for (const { x, z, h } of locations) {
    flowers.push(cube(x, z, h, 1.2 + Math.abs(Math.sin(x * 4 + z * 3)) * 0.55));
  }
  return { bark, flowers };
}

@Component({
  selector: 'app-equipment-qr-label',
  standalone: false,
  templateUrl: './equipment-qr-label.html',
  styleUrl: './equipment-qr-label.scss',
})
export class EquipmentQrLabel {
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
  readonly tree = treeVoxels();
  readonly floorLines = Array.from({ length: 25 }, (_, i) => i - 12);
  readonly petals = Array.from({ length: 16 }, (_, i) => ({
    left: 10 + ((i * 37) % 82),
    delay: -(i * 0.73),
    duration: 5 + (i % 4),
  }));
  readonly colors = [
    { value: 'rose', label: 'Pink blossoms' },
    { value: 'lilac', label: 'Lilac blossoms' },
    { value: 'peach', label: 'Peach blossoms' },
  ];
}

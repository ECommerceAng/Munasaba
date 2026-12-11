import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  NgZone,
  OnDestroy,
  inject,
  signal,
} from '@angular/core';

/** One service shown in the hero slider. Art lives in public/home-hero. */
interface HeroService {
  name: string;
  short: string;
  word: string;
  label: string;
  copy: string;
  hero: string | number;
  width: number;
  props: (string | number)[];
  bg: string;
  glow: string;
  wash: string;
  letter: string;
}

interface HeroProp {
  src: string;
  corner: boolean;
  style: Record<string, string>;
}

const CATALOG: HeroService[] = [
  { name: 'Catering', short: 'Catering', word: 'Catering', label: 'Food & hospitality', copy: 'Event menus, desserts and drinks.', hero: 'catering-hd', width: 394, props: [1, 2, 2, 1, 2, 2, 1], bg: '#f8dce5', glow: '#fff8e9', wash: '#f2c9d6', letter: '#c91845' },
  { name: 'Equipment Rentals', short: 'Equipment', word: 'Equipment', label: 'Furniture & equipment', copy: 'Chairs, tableware and equipment for your venue.', hero: 'equipment-table.png', width: 460, props: [4, 5, 'equipment-cart.png', 14, 4, 4, 5], bg: '#fff8e9', glow: '#ffffff', wash: '#f8dce5', letter: '#c91845' },
  { name: 'Venue Booking', short: 'Venues', word: 'Venues', label: 'Venue & space booking', copy: 'Find a space that fits your occasion and guest list.', hero: 'venue-hd', width: 504, props: [8, 10, 15, 8, 10, 8, 15], bg: '#bbddf2', glow: '#e6f3fb', wash: '#a9d2ee', letter: '#c91845' },
  { name: 'Event Planning', short: 'Planning', word: 'Planning', label: 'Event organization', copy: 'Bring timelines, suppliers and on-the-day details together.', hero: 7, width: 415, props: [8, 10, 15, 8, 15, 8, 10], bg: '#f8dce5', glow: '#fff8e9', wash: '#f2c9d6', letter: '#c91845' },
  { name: 'Décor & Design', short: 'Décor', word: 'Décor', label: 'Styling & design', copy: 'Floral arrangements, fabric and finishing touches for your event.', hero: 10, width: 465, props: ['rose-stems', 'silk-bow', 'gold-candle', 'glass-votive', 'napkin-ring', 'satin', 'crystal-ornament'], bg: '#fff8e9', glow: '#ffffff', wash: '#f8dce5', letter: '#c91845' },
  { name: 'Photography & Media', short: 'Media', word: 'Photography', label: 'Photography & media', copy: 'Photo and video coverage for the moments worth keeping.', hero: 11, width: 415, props: [12, 13, 8, 14, 12, 13, 12], bg: '#bbddf2', glow: '#e6f3fb', wash: '#a9d2ee', letter: '#c91845' },
  { name: 'Sound & Lighting', short: 'Lighting', word: 'Lighting', label: 'Sound, lighting & tech', copy: 'Event lighting, sound and technical support.', hero: 'spotlight-hd', width: 380, props: [13, 14, 11, 13, 12, 14, 13], bg: '#f8dce5', glow: '#fff8e9', wash: '#f2c9d6', letter: '#c91845' },
  { name: 'Delivery & Setup', short: 'Delivery', word: 'Delivery', label: 'Transport, delivery & setup', copy: 'Delivery, setup and collection for your event.', hero: 'red-case', width: 440, props: [1, 3, 8, 'satin', 2, 13, 12], bg: '#fff8e9', glow: '#ffffff', wash: '#f8dce5', letter: '#c91845' },
];

const SPOTS = [[30, 25, 125, -14], [72, 30, 132, 12], [17, 56, 175, -14], [87, 57, 167, 18], [71, 75, 138, -12], [0, 78, 272, -17], [99, 16, 237, 19]];
const DELIVERY_SPOTS = [[15, 34, 174, -11], [11, 68, 157, -7], [29, 68, 142, 4], [77, 27, 131, 12], [89, 43, 156, 5], [73, 69, 148, -12], [91, 73, 152, 8]];
const MOBILE_DELIVERY = [[12, 28, 112], [11, 52, 107], [21, 73, 120], [84, 25, 102], [89, 43, 114], [74, 75, 117], [89, 64, 108]];
const LAYER_FACTORS = [0.22, 0.17, 0.12, 0.3, 0.44];
const CONCISE = [0, 1, 6, 7];
const smooth = (t: number) => t * t * t * (t * (6 * t - 15) + 10);
const clamp = (t: number) => Math.min(1, Math.max(0, t));

/**
 * Full-screen services slider for the home page (from the "Full Homepage V5" design).
 * Eight services, layered art, arrows, tabs, keyboard, swipe and autoplay.
 */
@Component({
  selector: 'app-home-hero',
  standalone: false,
  templateUrl: './home-hero.html',
  styleUrls: ['./home-hero.scss', './home-hero-motion.scss'],
})
export class HomeHero implements AfterViewInit, OnDestroy {
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private zone = inject(NgZone);

  readonly catalog = CATALOG;
  /** Where each slide's button leads, in catalogue order. */
  readonly links = ['/catering', '/marketplace/products', '/venues', '/services', '/services', '/services', '/marketplace/products', '/services'];
  readonly concise = CONCISE;
  readonly shown = signal(0);
  readonly autoplay = signal(true);
  readonly wordSizes = signal<number[]>(CATALOG.map(() => 120));
  readonly slideStyles = CATALOG.map((s) => ({ '--bg': s.bg, '--glow': s.glow, '--wash': s.wash, '--letter': s.letter, '--hero': s.width + 'px' }));
  readonly props: HeroProp[][] = CATALOG.map((s, i) => s.props.map((n, j) => this.prop(i, n, j)));

  private slides: HTMLElement[] = [];
  private layers: HTMLElement[][] = [];
  private slider!: HTMLElement;
  private captions!: HTMLElement;
  private current = 0;
  private target = 0;
  private busy = false;
  private queued: { index: number; direction?: number } | null = null;
  private lastAction = 0;
  private lastChange = 0;
  private inView = true;
  private timer?: ReturnType<typeof setInterval>;
  private observers: { disconnect(): void }[] = [];
  private pointer: { id: number; x: number; y: number } | null = null;
  private reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  path(n: string | number): string {
    if (typeof n === 'string' && n.endsWith('.png')) return '/home-hero/' + n;
    return '/home-hero/' + (typeof n === 'number' ? 'p' + String(n).padStart(2, '0') : n) + '.webp';
  }

  private prop(i: number, n: string | number, j: number): HeroProp {
    const [x, y, w, r] = (i === 7 ? DELIVERY_SPOTS : SPOTS)[j];
    const [mx, my, mw] = i === 7 ? MOBILE_DELIVERY[j] : [x, y, w];
    return {
      src: this.path(n),
      corner: i !== 7 && j > 4,
      style: {
        '--x': x + '%', '--y': y + '%', '--w': w + 'px', '--mx': mx + '%', '--my': my + '%', '--mw': mw + 'px',
        '--r': r + 'deg', '--i': String(j), '--ox': ((x - 50) * 1.5).toFixed(0) + 'vw', '--oy': ((y - 50) * 1.2).toFixed(0) + 'vh', '--time': (3.4 + ((j * 13) % 17) * 0.12).toFixed(2) + 's', '--delay': (-j * 0.59).toFixed(2) + 's',
      },
    };
  }

  ngAfterViewInit(): void {
    const root = this.host.nativeElement;
    this.slider = root.querySelector('.slider') as HTMLElement;
    this.captions = root.querySelector('.captions') as HTMLElement;
    this.slides = Array.from(root.querySelectorAll<HTMLElement>('.slide'));
    this.layers = this.slides.map((s) => Array.from(s.querySelectorAll<HTMLElement>('.layer')));
    this.slides.forEach((s, i) => (s.hidden = i !== 0));
    this.enter(this.slides[0]);
    if (typeof IntersectionObserver === 'function') {
      const io = new IntersectionObserver(([e]) => {
        this.inView = e.intersectionRatio >= 0.45;
      }, { threshold: [0, 0.45, 1] });
      io.observe(this.slider);
      this.observers.push(io);
    }
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => this.resize());
      ro.observe(this.slider);
      this.observers.push(ro);
    }
    this.resize();
    document.fonts?.ready.then(() => this.resize());
    this.autoplay.set(!this.reduced);
    this.lastAction = performance.now() - 700;
    this.setTimer();
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
    this.observers.forEach((o) => o.disconnect());
  }

  togglePlay(): void {
    this.autoplay.update((v) => !v);
    this.lastAction = performance.now() - 3200;
    this.setTimer();
  }

  manual(index: number, direction?: number): void {
    this.lastAction = performance.now();
    if (this.busy) {
      this.queued = { index, direction };
      return;
    }
    this.go(index, direction);
  }

  step(dir: number): void {
    const n = this.slides.length;
    this.manual(((this.queued?.index ?? this.target) + dir + n) % n, dir);
  }

  @HostListener('document:keydown', ['$event'])
  onKey(e: KeyboardEvent): void {
    const t = e.target as HTMLElement | null;
    if (!this.inView || e.altKey || e.ctrlKey || e.metaKey || t?.closest?.('input,textarea,select,[contenteditable]')) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    this.step(e.key === 'ArrowLeft' ? -1 : 1);
  }

  down(e: PointerEvent): void {
    if (!e.isPrimary || e.button !== 0) return;
    this.pointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  }

  up(e: PointerEvent): void {
    if (this.pointer?.id !== e.pointerId) return;
    const dx = e.clientX - this.pointer.x;
    const dy = e.clientY - this.pointer.y;
    this.pointer = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) this.step(dx < 0 ? 1 : -1);
  }

  cancel(): void {
    this.pointer = null;
  }

  private setTimer(): void {
    clearInterval(this.timer);
    if (!this.autoplay()) return;
    this.zone.runOutsideAngular(() => {
      this.timer = setInterval(() => {
        const now = performance.now();
        const focused = this.host.nativeElement.querySelector('.controls :focus-visible');
        if (this.inView && !document.hidden && !this.busy && now - this.lastAction > 6000 && now - this.lastChange > 4300 && !focused) {
          this.zone.run(() => this.go((this.current + 1) % this.slides.length, 1));
        }
      }, 320);
    });
  }

  /** Each slide's pieces fly in with their own motion (see .slide.enter in the styles). */
  private enter(slide: HTMLElement): void {
    slide.classList.remove('enter');
    void slide.offsetWidth;
    slide.classList.add('enter');
    setTimeout(() => slide.classList.remove('enter'), 2400);
  }

  private go(index: number, dir?: number): void {
    if (this.busy || index === this.current) return;
    const direction = dir ?? (index > this.current ? 1 : -1);
    const from = this.current;
    const a = this.slides[from];
    const b = this.slides[index];
    let swapped = false;
    this.busy = true;
    this.target = index;
    b.hidden = false;
    if (!this.reduced) {
      this.enter(b);
      a.classList.add('leave');
    }
    a.style.zIndex = '2';
    b.style.zIndex = '1';
    const sync = () => {
      if (!swapped) {
        swapped = true;
        this.zone.run(() => this.shown.set(index));
      }
    };
    const done = () => {
      sync();
      a.hidden = true;
      a.classList.remove('leave');
      a.style.zIndex = '';
      b.style.zIndex = '';
      a.style.clipPath = '';
      [...this.layers[from], ...this.layers[index]].forEach((l) => (l.style.transform = ''));
      this.captions.style.opacity = '';
      this.current = index;
      this.busy = false;
      this.lastChange = performance.now();
      if (this.queued) {
        const next = this.queued;
        this.queued = null;
        this.go(next.index, next.direction);
      }
    };
    if (this.reduced) {
      done();
      return;
    }
    this.layers[index].forEach((l, i) => (l.style.transform = `translate3d(${direction * LAYER_FACTORS[i] * 100}%,0,0)`));
    let begin: number | undefined;
    const frame = (now: number) => {
      begin ??= now;
      const t = Math.min(1, (now - begin) / 1300);
      const c = smooth(t);
      const pct = (100 * c).toFixed(3) + '%';
      a.style.clipPath = direction > 0 ? `inset(0 ${pct} 0 0)` : `inset(0 0 0 ${pct})`;
      const ease = smooth(clamp((t - 0.05) / 0.93));
      this.layers[from].forEach((l) => (l.style.transform = `translate3d(${-direction * c * 10}%,0,0)`));
      this.layers[index].forEach((l, i) => (l.style.transform = `translate3d(${direction * (1 - ease) * LAYER_FACTORS[i] * 100}%,0,0)`));
      if (t >= 0.5) sync();
      this.captions.style.opacity = String(t < 0.5 ? 1 - smooth(clamp((t - 0.26) / 0.24)) : smooth(clamp((t - 0.5) / 0.31)));
      if (t < 1) requestAnimationFrame(frame);
      else done();
    };
    this.zone.runOutsideAngular(() => requestAnimationFrame(frame));
  }

  private resize(): void {
    const w = this.slider.clientWidth;
    const h = this.slider.clientHeight;
    const s = w <= 850 ? Math.min(w / 800, Math.max(0.28, (h - 175) / 530)) : Math.min(w / 1440, h / 805);
    this.slider.style.setProperty('--s', String(s));
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return;
    ctx.font = '600 100px Atelier, Georgia';
    const words = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('.word'));
    this.wordSizes.set(
      words.map((el) => {
        const measured = ctx.measureText(el.textContent || '').width / 100;
        return Math.floor(Math.min((w <= 850 ? 177 : 170) * s, (w * 0.88) / Math.max(1, measured)));
      }),
    );
  }
}

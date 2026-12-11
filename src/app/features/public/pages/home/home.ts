import { AfterViewInit, Component, ElementRef, inject, NgZone, OnDestroy, OnInit, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { CompaniesApiService } from '@core/api/companies-api.service';
import { LanguageService } from '@core/i18n/language.service';
import { FAQ } from '@core/support/faq.data';
import { Company } from '@core/models/user.model';
import { ProductService } from '../../../marketplace/data-access/product.service';
import {
  Product,
  ProductReview,
  getProductImage,
  getAverageProductRating,
} from '../../../marketplace/data-access/marketplace.models';
import { MemberFiveDataService } from '../../../services/data-access/member-five-data.service';
import { Offering } from '../../../services/data-access/offering.model';
@Component({
  selector: 'app-home',
  standalone: false,
  templateUrl: './home.html',
  styleUrls: ['./home.scss', './home-more.scss', './home-brief.scss'],
})
export class Home implements OnInit, AfterViewInit, OnDestroy {
  readonly auth = inject(AuthService);
  readonly lang = inject(LanguageService);
  readonly faqs = FAQ.slice(0, 6);
  private catalog = inject(ProductService);
  private companyApi = inject(CompaniesApiService);
  private serviceApi = inject(MemberFiveDataService);
  private router = inject(Router);
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private zone = inject(NgZone);
  private navFrame = 0;
  private readonly onScroll = () => {
    cancelAnimationFrame(this.navFrame);
    this.navFrame = requestAnimationFrame(() => this.syncNav());
  };
  products = signal<Product[]>([]);
  offerings = signal<Offering[]>([]);
  companies = signal<Company[]>([]);
  reviews = signal<ProductReview[]>([]);
  loading = signal(true);
  /** For sale / for rent switch. */
  readonly offerTab = signal<'sale' | 'rent'>('sale');
  /** Back-to-top button, shown once the hero is behind you. */
  readonly showTop = signal(false);
  /** Overview numbers count up from zero the first time they come into view. */
  readonly statShown = signal<number[]>([0, 0, 0]);
  readonly statsCounted = signal(false);
  private statsBox = viewChild<ElementRef<HTMLElement>>('statsBox');
  private statsObserver?: IntersectionObserver;
  /** Quick suggestion in the AI section (a simple estimate; the full plan lives on the AI page). */
  readonly occasions = ['Wedding', 'Engagement', 'Birthday', 'Graduation', 'Corporate event'];
  aiOccasion = 'Wedding';
  aiGuests = 80;
  aiBudget = 1500;
  readonly aiResult = signal<{ occasion: string; guests: number; budget: number; perGuest: number; items: { qty: number | string; label: string }[] } | null>(null);
  notice = signal('');
  search = '';
  readonly categories = [
    {
      label: 'Equipment',
      detail: 'For every kind of gathering',
      path: '/marketplace/products',
      symbol: '♧',
    },
    { label: 'Venues', detail: 'Find your perfect setting', path: '/venues', symbol: '⌂' },
    { label: 'Services', detail: 'Meet the right professionals', path: '/services', symbol: '✧' },
    { label: 'Catering', detail: 'Something for every guest', path: '/catering', symbol: '♨' },
    { label: 'Packages', detail: 'Thoughtful event collections', path: '/packages', symbol: '▦' },
    {
      label: 'Rentals',
      detail: 'More possibilities, less ownership',
      path: '/rentals',
      symbol: '♧',
    },
  ];
  async ngOnInit() {
    const results = await Promise.allSettled([
      firstValueFrom(this.catalog.getProducts()),
      this.serviceApi.getOfferings(),
      firstValueFrom(this.companyApi.getApproved()),
      firstValueFrom(this.catalog.getReviews()),
    ]);
    const [products, services, companies, reviews] = results;
    if (products.status === 'fulfilled') this.products.set(products.value);
    if (services.status === 'fulfilled') this.offerings.set(services.value);
    if (companies.status === 'fulfilled') this.companies.set(companies.value);
    if (reviews.status === 'fulfilled')
      this.reviews.set(
        reviews.value.filter(
          (r) =>
            r.targetType === 'product' &&
            r.type !== 'reply' &&
            (!r.status || r.status === 'visible') &&
            Number(r.rating) >= 1 &&
            Number(r.rating) <= 5 &&
            r.comment?.trim(),
        ),
      );
    if (results.some((r) => r.status === 'rejected'))
      this.notice.set(
        'Some collections could not be loaded. You can still browse the available sections.',
      );
    this.loading.set(false);
  }
  get sales() {
    return this.products()
      .filter((p) => p.offerType === 'sale')
      .slice(0, 4);
  }
  get rentals() {
    return this.products()
      .filter((p) => p.offerType === 'rent')
      .slice(0, 4);
  }
  kind(type: string) {
    return this.offerings()
      .filter((s) => s.kind === type)
      .slice(0, 3);
  }
  /** Platform overview: live counts. */
  get stats() {
    return [
      { value: this.products().length, label: 'Products to buy or rent' },
      { value: this.offerings().length, label: 'Venues, services and catering' },
      { value: this.companies().length, label: 'Trusted companies' },
    ];
  }
  /** Equipment categories, built from the products in the marketplace. */
  get equipmentCategories() {
    const groups = new Map<string, { name: string; id: string; count: number; product: Product }>();
    for (const p of this.products()) {
      const name = p.category?.trim();
      if (!name) continue;
      const g = groups.get(name);
      if (g) g.count++;
      else groups.set(name, { name, id: p.categoryId || '', count: 1, product: p });
    }
    return [...groups.values()].sort((a, b) => b.count - a.count).slice(0, 7);
  }
  /** Fixed links that fill the row up to seven arches, without repeating a category already shown. */
  get extraCategories() {
    const shown = new Set(this.equipmentCategories.map((c) => c.name.toLowerCase()));
    return this.categories.filter((c) => !shown.has(c.label.toLowerCase())).slice(0, 7 - shown.size);
  }
  /** The photo behind each arch door, picked by the category's name. */
  categoryPhoto(name: string, i: number): string {
    const n = name.toLowerCase();
    const pick = (file: string) => '/home-hero/' + file + '.webp';
    const map: [string[], string][] = [
      [['chair', 'furniture', 'seat', 'كرسي', 'أثاث'], 'chair-hd'],
      [['cater', 'food', 'menu', 'ضياف', 'طعام'], 'catering-hd'],
      [['venue', 'hall', 'قاع'], 'venue-hd'],
      [['light', 'إضاء'], 'spotlight-hd'],
      [['sound', 'audio', 'speaker', 'صوت'], 'speaker'],
      [['decor', 'flower', 'ديكور', 'ورد'], 'rose-stems'],
      [['table', 'طاول'], 'garden-set'],
      [['tent', 'outdoor', 'garden', 'خيم'], 'venue-garden'],
      [['tableware', 'plate', 'cutlery', 'صحون'], 'napkin-ring'],
      [['service', 'خدم'], 'production'],
      [['package', 'بكج'], 'night-dining'],
      [['rent', 'إيجار'], 'red-case'],
      [['equipment', 'معدات'], 'light-stand'],
    ];
    const hit = map.find(([keys]) => keys.some((k) => n.includes(k)));
    const fallback = ['ceremony', 'crystal-ornament', 'gold-candle', 'silk-bow', 'glass-votive', 'linens', 'catering-table'];
    return pick(hit ? hit[1] : fallback[i % fallback.length]);
  }
  /** A real photo dropped in public/categories/<name>.jpg shows first; the cut-out above stays as a fallback. */
  categoryBackground(name: string, i: number): string {
    const slug = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return `url('/categories/${slug}.jpg'), url('${this.categoryPhoto(name, i)}')`;
  }
  /** Most requested: the products sold or rented the most. */
  get mostRequested() {
    const demand = (p: Product) => (p.soldQuantity || 0) + (p.rentedQuantity || 0);
    return [...this.products()].sort((a, b) => demand(b) - demand(a) || (b.rating || 0) - (a.rating || 0)).slice(0, 5);
  }
  /** Event packages offered by venues, services and caterers. */
  get packageList() {
    return this.offerings()
      .flatMap((o) => (o.packages || []).map((pk) => ({ ...pk, offering: o })))
      .slice(0, 3);
  }
  get featuredCompanies() {
    return this.companies().slice(0, 8);
  }
  /** Offers: the lowest prices in the marketplace right now. */
  get offers() {
    const price = (p: Product) => (p.offerType === 'rent' ? p.dailyRentalPrice : p.salePrice) || 0;
    return [...this.products()].filter((p) => price(p) > 0).sort((a, b) => price(a) - price(b)).slice(0, 3);
  }
  get topReviews() {
    return this.reviews().slice(0, 3);
  }
  stars(n: number) {
    const r = Math.round(Number(n) || 0);
    return '★'.repeat(r) + '☆'.repeat(5 - r);
  }
  get aiPath() {
    return this.auth.canUseCustomerFeatures() ? '/ai/equipment' : this.startPath;
  }
  /** The home navbar takes the colour of the section under it: see-through on the hero, then pink, cream, blue or cherry. */
  ngAfterViewInit(): void {
    this.zone.runOutsideAngular(() => {
      addEventListener('scroll', this.onScroll, { passive: true });
      addEventListener('resize', this.onScroll, { passive: true });
    });
    this.syncNav();
    const box = this.statsBox()?.nativeElement;
    if (box && typeof IntersectionObserver === 'function') {
      this.statsObserver = new IntersectionObserver(([e]) => {
        if (!e.isIntersecting) return;
        this.statsObserver?.disconnect();
        this.countUp();
      }, { threshold: 0.4 });
      this.statsObserver.observe(box);
    } else this.statsCounted.set(true);
  }
  private countUp(): void {
    const start = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / 1400);
      const ease = 1 - Math.pow(1 - k, 3);
      this.statShown.set(this.stats.map((s) => Math.round(s.value * ease)));
      if (k < 1) requestAnimationFrame(tick);
      else this.statsCounted.set(true);
    };
    requestAnimationFrame(tick);
  }
  toTop(): void {
    scrollTo({ top: 0, behavior: 'smooth' });
  }
  suggest(): void {
    const guests = Math.max(1, Math.min(2000, Math.round(Number(this.aiGuests) || 0)));
    const budget = Math.max(0, Number(this.aiBudget) || 0);
    const extras: Record<string, string[]> = {
      Wedding: ['Stage and lighting', 'Flower arch', 'Sound system', 'Cake table'],
      Engagement: ['Flower arch', 'String lights', 'Sound system'],
      Birthday: ['Balloon decor', 'Dessert table', 'Speaker'],
      Graduation: ['Small stage', 'Sound system', 'Photo corner'],
      'Corporate event': ['Projector and screen', 'Microphones', 'Coffee station'],
    };
    this.aiResult.set({
      occasion: this.aiOccasion,
      guests,
      budget,
      perGuest: budget ? Math.round(budget / guests) : 0,
      items: [
        { qty: guests, label: 'chairs' },
        { qty: Math.ceil(guests / 8), label: 'round tables (8 seats)' },
        ...(extras[this.aiOccasion] || []).map((label) => ({ qty: '✓', label })),
      ],
    });
  }
  ngOnDestroy(): void {
    this.statsObserver?.disconnect();
    removeEventListener('scroll', this.onScroll);
    removeEventListener('resize', this.onScroll);
    cancelAnimationFrame(this.navFrame);
    delete document.documentElement.dataset['homeNav'];
  }
  private syncNav(): void {
    const line = 74;
    const html = document.documentElement;
    let tone: string | undefined;
    for (const el of Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[data-nav]'))) {
      const r = el.getBoundingClientRect();
      if (r.top <= line && r.bottom > line) tone = el.dataset['nav'];
    }
    const hero = this.host.nativeElement.querySelector('app-home-hero')?.getBoundingClientRect();
    if (hero) {
      const past = hero.bottom < 0;
      if (past !== this.showTop()) this.zone.run(() => this.showTop.set(past));
    }
    if (hero && hero.bottom > line) {
      if (hero.top < -8) html.dataset['homeNav'] = 'glass';
      else delete html.dataset['homeNav'];
    }
    else if (tone) html.dataset['homeNav'] = tone;
  }
  image = getProductImage;
  rating = getAverageProductRating;
  get startPath() {
    return !this.auth.isLoggedIn()
      ? '/account/register'
      : this.auth.canUseCustomerFeatures()
        ? '/events/new'
        : this.auth.isAdmin()
          ? '/admin'
          : '/seller/home';
  }
  find() {
    if (this.search.trim())
      void this.router.navigate(['/marketplace/search'], {
        queryParams: { q: this.search.trim() },
      });
  }
}

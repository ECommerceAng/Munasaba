import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { of } from 'rxjs';
import { AuthService } from '@core/auth/auth.service';
import { ProductService } from '../../marketplace/data-access/product.service';
import { CartService } from '../data-access/cart.service';
import { ShoppingAiService } from '../data-access/shopping-ai.service';
import { ShoppingAi } from './shopping-ai';
import { ShopRoutingModule } from '../shop-routing-module';
import { ShoppingToolsPage } from '../pages/shopping-tools-page';

describe('NVIDIA shopping UI', () => {
  const suggest = vi.fn();
  beforeEach(() => {
    suggest.mockReset();
    TestBed.configureTestingModule({
      imports: [ShoppingAi],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { requireAccount: () => ({ id: 'u1' }) } },
        { provide: ProductService, useValue: { getProducts: () => of([]) } },
        { provide: CartService, useValue: { items: signal([]), add: vi.fn() } },
        { provide: ShoppingAiService, useValue: { suggest } },
      ],
    });
  });
  it('keeps both NVIDIA tools reachable through the shop routes', () => {
    TestBed.configureTestingModule({ imports: [ShopRoutingModule] });
    const shopRoutes = TestBed.inject(Router).config;
    expect(shopRoutes.find((route) => route.path === 'assistant')?.component).toBe(ShoppingToolsPage);
    expect(shopRoutes.find((route) => route.path === 'quote-analyzer')?.data?.['mode']).toBe('analysis');
  });
  it('shows labeled inputs, keeps the action disabled until consent and displays NVIDIA setup errors', async () => {
    const fixture = TestBed.createComponent(ShoppingAi);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('textarea')?.closest('label')?.textContent).toContain(
      'ما الذي تحتاجه',
    );
    expect(root.querySelector<HTMLButtonElement>('button')?.disabled).toBe(true);
    fixture.componentInstance.request = 'chairs';
    fixture.componentInstance.consent = true;
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    expect(root.querySelector<HTMLButtonElement>('button')?.disabled).toBe(false);
    suggest.mockRejectedValue(new HttpErrorResponse({ status: 401 }));
    await fixture.componentInstance.run();
    fixture.detectChanges();
    expect(root.querySelector('[role=alert]')?.textContent).toContain('NVIDIA_API_KEY');
  });
  it('renders analysis output as text instead of executing model HTML', () => {
    const fixture = TestBed.createComponent(ShoppingAi);
    fixture.componentInstance.mode = 'analysis';
    fixture.componentInstance.analysis.set({
      summary: '<img src=x onerror=alert(1)>',
      risks: [],
      missing: [],
      questions: [],
      ranking: [],
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('img')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('<img src=x onerror=alert(1)>');
  });
});

import { TestBed } from '@angular/core/testing';
import { Router, RouterModule } from '@angular/router';
import { AuthService } from '@core/auth/auth.service';
import { AdminLayout } from './admin-layout';

describe('AdminLayout logout', () => {
  const auth = { logout: vi.fn() };
  const router = { navigate: vi.fn() };
  beforeEach(() => {
    auth.logout.mockReset(); router.navigate.mockReset();
    TestBed.configureTestingModule({ declarations: [AdminLayout], imports: [RouterModule], providers: [{ provide: AuthService, useValue: auth }, { provide: Router, useValue: router }] });
  });
  function create() { return TestBed.runInInjectionContext(() => new AdminLayout()); }

  it('waits for logout before navigating to login and ignores duplicate clicks', async () => {
    let finish!: () => void;
    auth.logout.mockReturnValue(new Promise<void>((resolve) => finish = resolve));
    router.navigate.mockResolvedValue(true);
    const page = create(); const pending = page.logout(); await page.logout();
    expect(auth.logout).toHaveBeenCalledTimes(1); expect(router.navigate).not.toHaveBeenCalled();
    expect(page.loggingOut()).toBe(true); finish(); await pending;
    expect(router.navigate).toHaveBeenCalledWith(['/account/login']); expect(page.loggingOut()).toBe(false);
  });

  it('retains the page and allows retry if logout fails', async () => {
    auth.logout.mockRejectedValue(new Error('offline'));
    const page = create(); await page.logout();
    expect(router.navigate).not.toHaveBeenCalled(); expect(page.logoutError()).toContain('try again');
    expect(page.loggingOut()).toBe(false);
    auth.logout.mockResolvedValue(undefined); router.navigate.mockResolvedValue(true); await page.logout();
    expect(page.logoutError()).toBe(''); expect(router.navigate).toHaveBeenCalledTimes(1);
  });
});

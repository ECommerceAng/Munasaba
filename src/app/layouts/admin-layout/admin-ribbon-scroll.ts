import { DOCUMENT } from '@angular/common';
import { afterNextRender, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';

/** Presentation only: replaces the affordance, never the underlying native scroll. */
@Directive({ selector: '[adminRibbonScroll]' })
export class AdminRibbonScroll {
  readonly adminRibbonScroll = input.required<HTMLElement | 'page'>();
  private readonly element: HTMLElement = inject(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);
  private readonly destroy = inject(DestroyRef);

  constructor() {
    afterNextRender(() => this.connect());
  }

  private connect(): void {
    const win = this.document.defaultView;
    if (!win) return;
    const value = this.adminRibbonScroll();
    const isPage = value === 'page';
    const viewport = (isPage ? this.document.scrollingElement : value) as HTMLElement | null;
    if (!viewport) return;
    const rail = this.element;
    const managedClass = isPage ? 'admin-page-ribbon-ready' : 'admin-side-ribbon-ready';
    const scope = isPage ? this.document.documentElement : viewport.parentElement;
    if (!scope) return;
    const forcedColors = win.matchMedia('(forced-colors: active)');
    const abort = new AbortController();
    const passive = { passive: true, signal: abort.signal };
    const active = { signal: abort.signal };
    let frame = 0;
    let pointer = -1;
    const maxScroll = () => Math.max(0, viewport.scrollHeight - viewport.clientHeight);
    const update = () => {
      frame = 0;
      const max = maxScroll();
      rail.hidden = forcedColors.matches || viewport.clientHeight === 0 || max < 2;
      if (rail.hidden) return;
      const ratio = Math.max(0, Math.min(1, viewport.scrollTop / max));
      rail.style.setProperty('--admin-bow-y', (15 + ratio * Math.max(0, rail.clientHeight - 30)) + 'px');
      rail.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
    };
    const schedule = () => { if (!frame) frame = win.requestAnimationFrame(update); };
    const applyMode = () => {
      scope.classList.toggle(managedClass, !forcedColors.matches);
      schedule();
    };
    const seek = (clientY: number) => {
      const rect = rail.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientY - rect.top - 15) / Math.max(1, rect.height - 30)));
      viewport.scrollTop = ratio * maxScroll();
    };

    (isPage ? win : viewport).addEventListener('scroll', schedule, passive);
    win.addEventListener('resize', schedule, passive);
    forcedColors.addEventListener('change', applyMode, active);
    rail.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !e.isPrimary) return;
      e.preventDefault();
      pointer = e.pointerId;
      rail.setPointerCapture(pointer);
      seek(e.clientY);
    }, active);
    rail.addEventListener('pointermove', e => {
      if (e.pointerId === pointer && rail.hasPointerCapture(pointer)) seek(e.clientY);
    }, active);
    rail.addEventListener('lostpointercapture', () => { pointer = -1; }, active);
    rail.addEventListener('keydown', e => {
      const offsets: Record<string, number> = {
        ArrowUp: -42, ArrowDown: 42, PageUp: -viewport.clientHeight * .85,
        PageDown: viewport.clientHeight * .85, Home: -viewport.scrollTop, End: maxScroll() - viewport.scrollTop,
      };
      if (!Object.hasOwn(offsets, e.key)) return;
      e.preventDefault();
      viewport.scrollTop += offsets[e.key];
    }, active);
    const resize = new ResizeObserver(schedule);
    resize.observe(isPage ? this.document.body : viewport);
    if (!isPage) for (const child of Array.from(viewport.children)) resize.observe(child);
    applyMode();
    this.destroy.onDestroy(() => {
      abort.abort();
      resize.disconnect();
      if (frame) win.cancelAnimationFrame(frame);
      scope.classList.remove(managedClass);
    });
  }
}
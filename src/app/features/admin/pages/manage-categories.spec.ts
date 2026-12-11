import { TestBed } from '@angular/core/testing';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { SharedModule } from '@shared/shared-module';
import { of, Subject, throwError } from 'rxjs';
import { AdminCategoriesService, AdminCategory } from '../data-access/admin-categories.service';
import { ManageCategories } from './manage-categories';

describe('ManageCategories', () => {
  const category: AdminCategory = { id: '1', name: 'Furniture', nameAr: '', slug: 'furniture', description: 'Event furniture',
    type: 'product', parentId: null, image: '', icon: '', isActive: true, sortOrder: 1, createdAt: '2026-12-08' };
  let api: { list: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn>; removeIfUnused: ReturnType<typeof vi.fn> };
  beforeEach(async () => {
    api = { list: vi.fn(() => of([category, { ...category, id: '2', type: 'service', name: 'Planning', slug: 'planning' },
      { ...category, id: '3', type: 'catering', slug: 'catering' }])), create: vi.fn(), update: vi.fn(), removeIfUnused: vi.fn() };
    await TestBed.configureTestingModule({ declarations: [ManageCategories], imports: [SharedModule, FormsModule, ReactiveFormsModule],
      providers: [{ provide: AdminCategoriesService, useValue: api }],
    }).compileComponents();
  });
  function create() {
    const fixture = TestBed.createComponent(ManageCategories); fixture.detectChanges(); return fixture;
  }
  it('opens a read-only category popup from View without allowing writes', () => {
    const fixture = create(); const page = fixture.componentInstance;
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    dialog.showModal = vi.fn();
    fixture.nativeElement.querySelector('[aria-label="View Furniture"]').click(); fixture.detectChanges();
    expect(dialog.showModal).toHaveBeenCalledOnce(); expect(page.mode()).toBe('view');
    expect(dialog.querySelector('form')).toBeNull(); expect(dialog.textContent).toContain('Event furniture');
    page.save(); expect(api.update).not.toHaveBeenCalled(); expect(api.create).not.toHaveBeenCalled();
  });

  it('shows all category types and retains search and status filters', () => {
    const page = create().componentInstance;
    expect(page.managed().length).toBe(3);
    page.filterType('product'); page.search('FURNITURE'); expect(page.filtered().length).toBe(1);
    page.filterActive('inactive'); expect(page.filtered()).toEqual([]);
  });

  it('opens an add popup, validates required fields and duplicate slugs, and creates a category', () => {
    const fixture = create(); const page = fixture.componentInstance;
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    dialog.showModal = vi.fn(); dialog.close = vi.fn();
    const add = Array.from(fixture.nativeElement.querySelectorAll('button')).find((button) => (button as HTMLButtonElement).textContent?.includes('Add category')) as HTMLButtonElement;
    add.click(); expect(dialog.showModal).toHaveBeenCalled(); page.save(); expect(api.create).not.toHaveBeenCalled();
    page.form.patchValue({ name: 'New category', slug: 'furniture' }); page.save();
    expect(page.actionError()).toContain('already used');
    page.form.patchValue({ slug: 'new-category', type: 'service' });
    api.create.mockImplementation((body) => of({ ...category, ...body, id: '4' })); page.save();
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'New category', slug: 'new-category', type: 'service' }));
    expect(page.categories().length).toBe(4);
  });

  it('edits category type while preserving unrelated metadata', () => {
    const page = create().componentInstance;
    page.open('edit', category); page.form.patchValue({ name: 'Updated Furniture', isActive: false, type: 'service' });
    api.update.mockReturnValue(of({ ...category, name: 'Updated Furniture', isActive: false })); page.save();
    expect(api.update).toHaveBeenCalledWith('1', expect.objectContaining({ name: 'Updated Furniture', type: 'service', isActive: false }));
    expect(api.update.mock.calls[0][1]).not.toHaveProperty('parentId');
    expect(api.update.mock.calls[0][1]).not.toHaveProperty('createdAt');
  });
  it('keeps unknown types visible and allows correction to venue or catering', () => {
    const page = create().componentInstance;
    const unknown = { ...category, id: '9', type: 'type 9', slug: 'unknown' };
    page.categories.update(rows => [...rows, unknown, { ...category, id: '10', type: 'venue', slug: 'venues' }]);
    page.filterType('__unknown__'); expect(page.filtered()).toEqual([unknown]);
    page.filterType('venue'); expect(page.filtered()).toHaveLength(1);
    page.open('edit', unknown); page.form.patchValue({ type: 'catering' });
    api.update.mockReturnValue(of({ ...unknown, type: 'catering' })); page.save();
    expect(api.update).toHaveBeenCalledWith('9', expect.objectContaining({ type: 'catering' }));
    expect(page.categories().find(row => row.id === '9')!.type).toBe('catering');
  });

  it('requires confirmation, retains an ordered category, and blocks duplicate submissions', () => {
    const page = create().componentInstance;
    page.open('edit', category); page.confirmDelete(); expect(api.removeIfUnused).not.toHaveBeenCalled();
    const pending = new Subject<AdminCategory>(); api.removeIfUnused.mockReturnValue(pending);
    page.open('delete', category); expect(api.removeIfUnused).not.toHaveBeenCalled();
    page.confirmDelete(); page.confirmDelete(); expect(api.removeIfUnused).toHaveBeenCalledTimes(1);
    pending.error(new Error('This category is referenced by a customer order and cannot be deleted.'));
    expect(page.categories().length).toBe(3); expect(page.actionError()).toContain('cannot be deleted'); expect(page.saving()).toBe(false);
  });

  it('removes an unused category only after successful deletion', () => {
    const page = create().componentInstance;
    api.removeIfUnused.mockReturnValue(of(category)); page.open('delete', category); page.confirmDelete();
    expect(page.categories().find((item) => item.id === '1')).toBeUndefined(); expect(page.selected()).toBeNull();
  });

  it('shows load failures without reporting a successful empty list', () => {
    api.list.mockReturnValue(throwError(() => new Error('offline')));
    const page = create().componentInstance; expect(page.loaded()).toBe(false); expect(page.error()).toContain('could not be loaded');
  });
});

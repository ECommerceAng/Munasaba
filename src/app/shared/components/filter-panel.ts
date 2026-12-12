import { Component, EventEmitter, Input, Output, ViewEncapsulation } from '@angular/core';

/** One removable entry in the panel's "Selected filters" row. */
export interface FilterChip {
  label: string;
  remove: () => void;
}

export type FilterIcon =
  | 'category' | 'utensils' | 'venue' | 'service' | 'location' | 'wallet' | 'users' | 'star'
  | 'calendar' | 'leaf' | 'cloche' | 'shield' | 'search' | 'store' | 'sort' | 'box' | 'tag';

let nextPanelId = 0;
let nextSectionId = 0;

/**
 * Shared customer filter sidebar: cherry header with gingham strip, selected-filter chips,
 * accordion sections (app-filter-section) and an Apply button. Each page keeps its own
 * filter controls and state; they are projected into the sections.
 */
@Component({
  selector: 'app-filter-panel',
  standalone: false,
  templateUrl: './filter-panel.html',
  styleUrl: './filter-panel.scss',
  // Styles also cover the projected filter controls, so they are not view-encapsulated.
  encapsulation: ViewEncapsulation.None,
  host: { class: 'fp', '[class.fp-open]': 'open' },
})
export class FilterPanel {
  @Input() heading = 'Refine your search';
  @Input() subtitle = 'Find the perfect match for your event.';
  @Input() ariaLabel = 'Search filters';
  @Input() applyLabel = 'Apply Filters';
  @Input() chips: FilterChip[] = [];
  /** Mobile drawer state. On wide screens the filters are always shown. */
  @Input() open = false;
  @Output() openChange = new EventEmitter<boolean>();
  @Output() resetAll = new EventEmitter<void>();
  @Output() apply = new EventEmitter<void>();

  readonly bodyId = `fp-body-${++nextPanelId}`;

  toggle(): void {
    this.setOpen(!this.open);
  }

  onApply(): void {
    this.apply.emit();
    this.setOpen(false);
  }

  trackChip(_: number, chip: FilterChip): string {
    return chip.label;
  }

  private setOpen(open: boolean): void {
    this.open = open;
    this.openChange.emit(open);
  }
}

/** One accordion group inside app-filter-panel. The page's own controls are projected in. */
@Component({
  selector: 'app-filter-section',
  standalone: false,
  templateUrl: './filter-section.html',
  host: { class: 'fp-section', '[class.fp-section-open]': 'expanded' },
})
export class FilterSection {
  @Input() heading = '';
  @Input() icon: FilterIcon = 'category';
  @Input() expanded = false;
  /** Optional number of active values in this group, shown beside the title. */
  @Input() count: number | null = null;

  readonly bodyId = `fp-section-${++nextSectionId}`;

  toggle(): void {
    this.expanded = !this.expanded;
  }
}

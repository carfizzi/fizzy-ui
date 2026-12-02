import { Component, Directive, Renderer2, afterRenderEffect, computed, inject, input, model } from '@angular/core';
import { Grid, GridCell, GridCellWidget, GridRow } from '@angular/aria/grid';

/**
 * Data grid on your own table: `<table fzGrid aria-label="…">` → `<tr fzGridRow>` →
 * `<th fzGridCell role="columnheader">` / `<td fzGridCell>`. One Tab stop; arrows, Home/End and
 * Ctrl+Home/End move between cells. `enableSelection` (+ `multi`) selects cells (`[(selected)]`).
 * Sortable: bind `[(sort)]` and put a `<button fzGridSort="column">` in header cells; you sort the rows.
 */
@Directive({
  selector: 'table[fzGrid]',
  hostDirectives: [
    {
      directive: Grid,
      inputs: ['enableSelection', 'disabled', 'softDisabled', 'focusMode', 'rowWrap', 'colWrap', 'multi', 'selectionMode'],
    },
  ],
  host: { class: 'group/grid w-full border-collapse rounded-md text-sm text-foreground outline-none' },
})
export class FzGrid {
  readonly sort = model<FzSort | undefined>();
}

export interface FzSort {
  column: string;
  direction: 'ascending' | 'descending';
}

@Directive({
  selector: 'tr[fzGridRow]',
  hostDirectives: [{ directive: GridRow, inputs: ['rowIndex'] }],
  host: { class: 'border-b' },
})
export class FzGridRow {}

/** `disabled` has no boolean transform in Aria: write `[disabled]="true"`. */
@Directive({
  selector: '[fzGridCell]',
  hostDirectives: [
    {
      directive: GridCell,
      inputs: ['role', 'rowSpan', 'colSpan', 'rowIndex', 'colIndex', 'disabled', 'selected', 'selectable'],
      outputs: ['selectedChange'],
    },
  ],
  host: {
    // Aria finds a widget's cell with closest('[ngGridCell]'): without it, clicking or focusing a widget never moves the active cell
    ngGridCell: '',
    class:
      'h-10 px-2 text-start align-middle outline-none ' +
      // Aria keeps one cell active even at rest: show it only while focus is in the grid.
      'group-focus-within/grid:data-[active=true]:ring-2 group-focus-within/grid:data-[active=true]:ring-inset group-focus-within/grid:data-[active=true]:ring-ring ' +
      '[&[role=columnheader]]:font-medium [&[role=columnheader]]:text-muted-foreground ' +
      'aria-selected:bg-accent aria-selected:text-accent-foreground aria-disabled:opacity-50',
  },
})
export class FzGridCell {}

/**
 * Editable cell content: `<td fzGridCell><input fzGridCellInput widgetType="editable" aria-label="…"></td>`.
 * The input takes the cell's focus. Enter or typing starts editing (arrows move the caret, not the
 * grid); Enter or Escape stops.
 * Use `widgetType="simple"` for a button (Enter/Space click it).
 */
@Directive({
  selector: '[fzGridCellInput]',
  hostDirectives: [
    { directive: GridCellWidget, inputs: ['widgetType', 'disabled', 'focusTarget'], outputs: ['activated', 'deactivated'] },
  ],
  host: {
    ngGridCellWidget: '', // see ngGridCell above
    class:
      '-ms-1 h-8 w-full rounded-sm bg-transparent px-1 outline-none ' +
      // the cell ring shows where focus is; this one says "editing"
      'data-[active-control=widget]:ring-2 data-[active-control=widget]:ring-ring',
  },
})
export class FzGridCellInput {}

/**
 * A sortable column: `<th fzGridCell role="columnheader"><button fzGridSort="name">Name</button></th>`.
 * The button is the cell's widget (it takes the cell's focus; Enter, Space or a click sort), and the
 * sorted column's cell gets `aria-sort`. Cycles ascending → descending → unsorted.
 */
@Component({
  selector: 'button[fzGridSort]',
  hostDirectives: [GridCellWidget],
  host: {
    ngGridCellWidget: '', // see ngGridCell above
    type: 'button',
    class:
      '-mx-1 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-sm px-1 font-medium outline-none transition-colors hover:bg-accent hover:text-accent-foreground',
    '(click)': 'cycle()',
    // the grid takes Enter/Space for selection (and prevents the native click): sort first
    '(keydown.enter)': 'onKey($event)',
    '(keydown.space)': 'onKey($event)',
  },
  template: `
    <ng-content />
    <svg viewBox="0 0 16 16" class="size-3.5" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      @switch (direction()) {
        @case ('ascending') { <path d="M8 13V3M4 7l4-4 4 4" /> }
        @case ('descending') { <path d="M8 3v10M4 9l4 4 4-4" /> }
        @default { <path d="M5 6l3-3 3 3M5 10l3 3 3-3" opacity="0.5" /> }
      }
    </svg>
  `,
})
export class FzGridSort {
  readonly column = input.required<string>({ alias: 'fzGridSort' });
  private readonly grid = inject(FzGrid);
  protected readonly direction = computed(() => {
    const sort = this.grid.sort();
    return sort?.column === this.column() ? sort.direction : undefined;
  });

  constructor() {
    // aria-sort belongs on the column header, which is the user's element
    const cell = inject(GridCell).element as HTMLElement;
    const renderer = inject(Renderer2);
    afterRenderEffect({
      write: () => {
        const direction = this.direction();
        if (direction) renderer.setAttribute(cell, 'aria-sort', direction);
        else renderer.removeAttribute(cell, 'aria-sort');
      },
    });
  }

  protected onKey(event: Event) {
    event.preventDefault();
    event.stopPropagation();
    this.cycle();
  }

  protected cycle() {
    const next = { undefined: 'ascending', ascending: 'descending', descending: undefined } as const;
    const direction = next[this.direction() ?? 'undefined'];
    this.grid.sort.set(direction && { column: this.column(), direction });
  }
}

/**
 * Any other control in a cell, unstyled: `<td fzGridCell><input type="checkbox" fzCheckbox fzGridCellWidget aria-label="…"></td>`.
 * It takes the cell's focus; `widgetType` as on `fzGridCellInput` (default `simple`: keys reach the control).
 */
@Directive({
  selector: '[fzGridCellWidget]',
  hostDirectives: [
    { directive: GridCellWidget, inputs: ['widgetType', 'disabled', 'focusTarget'], outputs: ['activated', 'deactivated'] },
  ],
  host: { ngGridCellWidget: '' }, // see ngGridCell above
})
export class FzGridCellWidget {}

export const FZ_GRID = [FzGrid, FzGridRow, FzGridCell, FzGridCellInput, FzGridCellWidget, FzGridSort] as const;

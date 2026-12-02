import { Component, computed, signal } from '@angular/core';
import { FZ_BADGE } from './badge';
import { FZ_BUTTON } from './button';
import { FZ_CHECKBOX } from './checkbox';
import { fzDataTable } from './data-table';
import { FZ_GRID } from './grid';
import { FZ_INPUT } from './input';
import { FZ_PAGINATION } from './pagination';
import { FZ_SELECT } from './select';

export interface FzTask {
  id: string;
  title: string;
  status: 'Todo' | 'In progress' | 'Done';
  priority: 'Low' | 'Medium' | 'High';
}

const TITLES = [
  'Write the release notes', 'Fix the login redirect', 'Review the pricing page', 'Update dependencies', 'Add dark mode to emails',
  'Translate the onboarding', 'Remove the old API', 'Measure page load time', 'Draft the Q1 roadmap', 'Archive closed tickets',
  'Rotate the signing keys', 'Plan the user interviews', 'Clean up feature flags', 'Document the webhooks', 'Fix flaky tests',
  'Resize the hero images', 'Audit color contrast', 'Set up error alerts', 'Shorten the signup form', 'Retire the beta banner',
];

/**
 * A task list (a block: edit it freely): search, status and priority filters, sortable columns, pages,
 * row selection and a bulk action. Built on `fzDataTable`: the filters narrow `data` before it, the
 * search is its `query`. `[tasks]` would replace the sample data in your copy.
 */
@Component({
  selector: 'fz-table-block',
  imports: [FZ_BADGE, FZ_BUTTON, FZ_CHECKBOX, FZ_GRID, FZ_INPUT, FZ_PAGINATION, FZ_SELECT],
  host: { class: 'block min-h-svh w-full p-6' },
  template: `
    <div class="mx-auto flex max-w-4xl flex-col gap-4">
      <header class="flex flex-col gap-1">
        <h1 class="text-2xl font-semibold tracking-tight">Tasks</h1>
        <p class="text-sm text-muted-foreground">Everything the team is working on.</p>
      </header>

      <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
        <input
          #search
          fzInput
          type="search"
          class="w-full sm:w-64"
          placeholder="Search tasks…"
          aria-label="Search tasks"
          [value]="table.query()"
          (input)="table.query.set($any($event.target).value)"
        />
        <fz-select class="w-40!" aria-label="Status" [(value)]="status">
          <fz-select-item value="" label="All statuses" />
          @for (s of statuses; track s) { <fz-select-item [value]="s" [label]="s" /> }
        </fz-select>
        <fz-select class="w-40!" aria-label="Priority" [(value)]="priority">
          <fz-select-item value="" label="All priorities" />
          @for (p of priorities; track p) { <fz-select-item [value]="p" [label]="p" /> }
        </fz-select>
        @if (status() || priority() || table.query()) {
          <!-- the button goes away: focus moves to the search, not to the page -->
          <button fzButton variant="ghost" (click)="clearFilters(); search.focus()">Clear filters</button>
        }
        <!-- aria-disabled, not disabled: the button keeps focus after it runs and empties the selection -->
        <button
          fzButton
          variant="outline"
          class="ms-auto aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          [attr.aria-disabled]="!table.selectedRows().length || null"
          (click)="markDone()"
        >
          Mark as done
        </button>
      </div>

      <div class="overflow-x-auto rounded-md border">
        <table fzGrid aria-label="Tasks" [(sort)]="table.sort">
          <tr fzGridRow>
            <th fzGridCell role="columnheader" class="w-10">
              <input
                type="checkbox"
                fzCheckbox
                fzGridCellWidget
                aria-label="Select all on this page"
                [checked]="table.allSelected()"
                [indeterminate]="table.someSelected()"
                (change)="table.toggleAll()"
              />
            </th>
            <th fzGridCell role="columnheader" class="w-24"><button fzGridSort="id">Task</button></th>
            <th fzGridCell role="columnheader"><button fzGridSort="title">Title</button></th>
            <th fzGridCell role="columnheader"><button fzGridSort="status">Status</button></th>
            <th fzGridCell role="columnheader"><button fzGridSort="priority">Priority</button></th>
          </tr>
          @for (task of table.rows(); track task.id) {
            <tr fzGridRow class="last:border-b-0 aria-selected:bg-muted" [attr.aria-selected]="table.isSelected(task)">
              <td fzGridCell>
                <input
                  type="checkbox"
                  fzCheckbox
                  fzGridCellWidget
                  [attr.aria-label]="'Select ' + task.title"
                  [checked]="table.isSelected(task)"
                  (change)="table.toggle(task)"
                />
              </td>
              <td fzGridCell class="whitespace-nowrap text-muted-foreground tabular-nums">{{ task.id }}</td>
              <td fzGridCell class="font-medium">{{ task.title }}</td>
              <td fzGridCell><span fzBadge [variant]="task.status === 'Done' ? 'secondary' : 'outline'">{{ task.status }}</span></td>
              <td fzGridCell>{{ task.priority }}</td>
            </tr>
          } @empty {
            <tr fzGridRow>
              <td fzGridCell [colSpan]="5" class="h-24 text-center! text-muted-foreground">No tasks match these filters.</td>
            </tr>
          }
        </table>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <p role="status">{{ table.selectedRows().length }} selected, {{ table.filtered().length }} of {{ tasks().length }} tasks</p>
        <fz-pagination size="sm" label="Task pages" [(page)]="table.page" [pageCount]="table.pageCount()" />
      </div>
    </div>
  `,
})
export class FzTableBlock {
  protected readonly statuses = ['Todo', 'In progress', 'Done'] as const;
  protected readonly priorities = ['Low', 'Medium', 'High'] as const;
  protected readonly tasks = signal<FzTask[]>(
    TITLES.map((title, i) => ({
      id: `TASK-${101 + i}`,
      title,
      status: this.statuses[(i + Math.floor(i / 3)) % 3], // every status meets every priority
      priority: this.priorities[i % 3],
    })),
  );
  protected readonly status = signal('');
  protected readonly priority = signal('');
  // The filters narrow the data; the search and the rest are fzDataTable's.
  private readonly visible = computed(() =>
    this.tasks().filter((t) => (!this.status() || t.status === this.status()) && (!this.priority() || t.priority === this.priority())),
  );
  protected readonly table = fzDataTable({
    data: this.visible,
    key: (t) => t.id,
    // Priority sorts by rank, not by name.
    sortValue: (t, column) => (column === 'priority' ? this.priorities.indexOf(t.priority) : t[column as keyof FzTask]),
  });

  protected clearFilters() {
    this.status.set('');
    this.priority.set('');
    this.table.query.set('');
  }

  protected markDone() {
    if (!this.table.selectedRows().length) return;
    const done = new Set(this.table.selectedRows().map((t) => t.id));
    this.tasks.update((list) => list.map((t) => (done.has(t.id) ? { ...t, status: 'Done' } : t)));
    this.table.selection.set(new Set());
  }
}

export const FZ_TABLE_BLOCK = [FzTableBlock] as const;

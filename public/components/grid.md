# Grid

> A data table with cell navigation, selection, sortable columns and editable cells.

`npx fizzy-ui add grid` copies `grid.ts` into `src/app/ui/` and installs `@angular/aria`, `@angular/cdk`.

## Usage

```ts
import { Component, computed, signal } from '@angular/core';
import { FZ_GRID, FzSort } from './ui/grid';

@Component({
  imports: [FZ_GRID],
  template: `
    <div class="flex w-full max-w-md flex-col gap-2">
      <div class="rounded-md border">
        <table fzGrid aria-label="Team" [enableSelection]="true" selectionMode="explicit" [(sort)]="sort">
          <tr fzGridRow>
            <th fzGridCell role="columnheader" [selectable]="false"><button fzGridSort="name">Name</button></th>
            <th fzGridCell role="columnheader" [selectable]="false"><button fzGridSort="role">Role</button></th>
            <th fzGridCell role="columnheader" [selectable]="false">City (editable)</th>
          </tr>
          @for (person of sorted(); track person.name) {
            <tr fzGridRow class="last:border-b-0">
              <td fzGridCell>{{ person.name }}</td>
              <td fzGridCell [disabled]="person.role === 'Retired'">{{ person.role }}</td>
              <td fzGridCell>
                <input
                  fzGridCellInput
                  widgetType="editable"
                  [attr.aria-label]="person.name + ' city'"
                  [value]="person.city"
                  (change)="setCity(person.name, $any($event.target).value)"
                />
              </td>
            </tr>
          }
        </table>
      </div>
      <p class="text-sm text-muted-foreground">Cities: {{ cities() }}</p>
    </div>
  `,
})
export class Demo {
  protected readonly people = signal([
    { name: 'Ada', role: 'Engineer', city: 'London' },
    { name: 'Grace', role: 'Admiral', city: 'Arlington' },
    { name: 'Alan', role: 'Retired', city: 'Wilmslow' },
  ]);
  protected readonly sort = signal<FzSort | undefined>(undefined);
  protected readonly sorted = computed(() => {
    const sort = this.sort();
    if (!sort) return this.people();
    const key = sort.column as 'name' | 'role';
    const dir = sort.direction === 'ascending' ? 1 : -1;
    return [...this.people()].sort((a, b) => a[key].localeCompare(b[key]) * dir);
  });
  protected readonly cities = computed(() => this.people().map((p) => p.city).join(', '));
  protected setCity(name: string, city: string) {
    this.people.update((list) => list.map((p) => (p.name === name ? { ...p, city } : p)));
  }
}
```

## Keyboard

| Key | Action |
|---|---|
| ← → ↑ ↓ | Move between cells |
| Home / End | First or last cell in the row |
| Ctrl+Home / Ctrl+End | First or last cell in the grid |
| Space | Select the cell |
| Enter / typing | Start editing an editable cell |
| Enter / Escape | Stop editing |
| Enter / Space on a sort button | Sort by that column (ascending, descending, unsorted) |

## Accessibility

- One Tab stop for the whole grid.
- Give the table an aria-label and each editable input its own label.
- A sort button is the header cell's widget, so arrows reach it like any cell; the sorted column header has aria-sort.

## Testing

`npx fizzy-ui add grid --harness` also copies `grid.harness.ts` (Angular CDK test harnesses): `FzGridHarness` (methods documented in https://raw.githubusercontent.com/carfizzi/fizzy-ui/main/registry/testing/grid.harness.ts).

## Source

https://raw.githubusercontent.com/carfizzi/fizzy-ui/main/registry/ui/grid.ts (the file `add` copies; its doc comments describe the inputs)

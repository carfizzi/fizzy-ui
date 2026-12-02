# Table with filters

> A task list: search, status and priority filters, sorting, pages, row selection and a bulk action.

`npx fizzy-ui add table-block` copies `table-block.ts`, `badge.ts`, `button.ts`, `checkbox.ts`, `data-table.ts`, `grid.ts`, `pagination.ts`, `input.ts`, `select.ts` into `src/app/ui/` and installs `@angular/aria`, `@angular/cdk`.

## Usage

```ts
import { Component } from '@angular/core';
import { FZ_TABLE_BLOCK } from './ui/table-block';

// Or route to it: { path: 'tasks', component: FzTableBlock }
@Component({
  imports: [FZ_TABLE_BLOCK],
  template: `<fz-table-block />`,
})
export class Demo {}
```

## Accessibility

- The filters are a labelled group; the result count is a live region, so filtering is announced.
- The table is a grid: one Tab stop, arrows between cells, Space on a checkbox selects the row.

## Source

https://raw.githubusercontent.com/carfizzi/fizzy-ui/main/registry/ui/table-block.ts (the file `add` copies; its doc comments describe the inputs)

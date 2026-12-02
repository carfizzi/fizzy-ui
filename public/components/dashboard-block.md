# Dashboard

> An app dashboard: collapsible sidebar, header, stat cards and a table of recent orders.

`npx fizzy-ui add dashboard-block` copies `dashboard-block.ts`, `avatar.ts`, `badge.ts`, `button.ts`, `card.ts`, `sidebar.ts`, `table.ts` into `src/app/ui/`.

## Usage

```ts
import { Component } from '@angular/core';
import { FZ_DASHBOARD_BLOCK } from './ui/dashboard-block';

// Or route to it: { path: '', component: FzDashboardBlock }
@Component({
  imports: [FZ_DASHBOARD_BLOCK],
  template: `<fz-dashboard-block />`,
})
export class Demo {}
```

## Accessibility

- The sidebar is a column on wide screens and a modal drawer on phones (focus moves in, Escape closes it).
- The current page has aria-current="page" and names the header (h1).
- The content is a div: the main landmark belongs to your app shell around the router outlet.

## Source

https://raw.githubusercontent.com/carfizzi/fizzy-ui/main/registry/ui/dashboard-block.ts (the file `add` copies; its doc comments describe the inputs)

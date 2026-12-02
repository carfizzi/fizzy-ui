import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { Component, signal } from '@angular/core';
import { FZ_AVATAR } from './avatar';
import { FZ_BADGE } from './badge';
import { FZ_BUTTON } from './button';
import { FZ_CARD } from './card';
import { FZ_SIDEBAR } from './sidebar';
import { FZ_TABLE } from './table';

/**
 * An app dashboard (a block: edit it freely): a sidebar that collapses (a drawer on phones), a header,
 * four stat cards and a table of recent orders. The data is made up: replace it with yours, and the
 * sidebar buttons with `routerLink`s (`aria-current` then comes from `ariaCurrentWhenActive="page"`).
 */
@Component({
  selector: 'fz-dashboard-block',
  imports: [CurrencyPipe, DecimalPipe, FZ_AVATAR, FZ_BADGE, FZ_BUTTON, FZ_CARD, FZ_SIDEBAR, FZ_TABLE],
  host: { class: 'flex h-svh w-full' },
  template: `
    <div fzSidebarLayout class="h-full">
      <fz-sidebar aria-label="App">
        <p class="px-2 pt-1 font-semibold">Acme Inc.</p>
        <nav aria-label="Main" class="flex flex-col gap-1">
          <h2 fzSidebarGroupLabel>Store</h2>
          @for (p of pages; track p) {
            <button fzSidebarItem [attr.aria-current]="p === page() ? 'page' : null" (click)="page.set(p)">{{ p }}</button>
          }
        </nav>
      </fz-sidebar>

      <div class="flex min-w-0 flex-1 flex-col">
        <header class="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <button fzButton fzSidebarTrigger variant="ghost" size="sm" icon aria-label="Toggle sidebar">
            <svg viewBox="0 0 16 16" class="size-4" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="2" y="3" width="12" height="10" rx="1.5" /><path d="M6 3v10" /></svg>
          </button>
          <h1 class="text-base font-semibold">{{ page() }}</h1>
          <fz-avatar class="ms-auto" size="sm" alt="Signed in as Ada Byron" fallback="AB" />
        </header>

        <!-- a div, not main: your app shell around the router outlet usually has the main landmark -->
        <div class="flex flex-1 flex-col gap-6 overflow-auto p-4 md:p-6">
          <ul class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="This month">
            @for (stat of stats; track stat.label) {
              <li fzCard class="gap-2 py-4">
                <p fzCardHeader class="px-4 text-sm text-muted-foreground">{{ stat.label }}</p>
                <p fzCardContent class="px-4 text-2xl font-semibold tabular-nums">
                  {{ stat.currency ? (stat.value | currency: 'USD' : 'symbol' : '1.0-0') : (stat.value | number) }}
                </p>
                <p class="px-4 text-xs text-muted-foreground">
                  <span [class]="stat.change >= 0 ? 'text-foreground' : 'text-destructive'">{{ stat.change >= 0 ? '+' : '' }}{{ stat.change }}%</span>
                  from last month
                </p>
              </li>
            }
          </ul>

          <section fzCard aria-labelledby="fz-dashboard-orders">
            <div fzCardHeader>
              <h2 fzCardTitle id="fz-dashboard-orders">Recent orders</h2>
              <p fzCardDescription>The last {{ orders.length }} orders in your store.</p>
            </div>
            <div fzCardContent class="overflow-x-auto">
              <table fzTable>
                <thead>
                  <tr><th scope="col">Customer</th><th scope="col">Status</th><th scope="col">Date</th><th scope="col" class="text-end!">Amount</th></tr>
                </thead>
                <tbody>
                  @for (order of orders; track order.id) {
                    <tr>
                      <td>
                        <div class="font-medium">{{ order.customer }}</div>
                        <div class="text-xs text-muted-foreground">{{ order.email }}</div>
                      </td>
                      <td><span fzBadge [variant]="order.status === 'Refunded' ? 'outline' : order.status === 'Paid' ? 'secondary' : 'default'">{{ order.status }}</span></td>
                      <td class="whitespace-nowrap">{{ order.date }}</td>
                      <td class="text-end tabular-nums">{{ order.amount | currency }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  `,
})
export class FzDashboardBlock {
  protected readonly pages = ['Overview', 'Orders', 'Products', 'Customers', 'Settings'];
  protected readonly page = signal('Overview');
  protected readonly stats = [
    { label: 'Revenue', value: 45231, currency: true, change: 20.1 },
    { label: 'Orders', value: 2350, currency: false, change: 18 },
    { label: 'Customers', value: 573, currency: false, change: 4.3 },
    { label: 'Refunds', value: 1204, currency: true, change: -2.5 },
  ];
  protected readonly orders = [
    { id: 1, customer: 'Ada Byron', email: 'ada@example.com', status: 'Paid', date: 'Dec 1', amount: 250 },
    { id: 2, customer: 'Alan Turing', email: 'alan@example.com', status: 'Pending', date: 'Dec 1', amount: 150 },
    { id: 3, customer: 'Grace Hopper', email: 'grace@example.com', status: 'Paid', date: 'Nov 30', amount: 350 },
    { id: 4, customer: 'Edsger Dijkstra', email: 'edsger@example.com', status: 'Refunded', date: 'Nov 29', amount: 450 },
    { id: 5, customer: 'Barbara Liskov', email: 'barbara@example.com', status: 'Paid', date: 'Nov 28', amount: 550 },
  ];
}

export const FZ_DASHBOARD_BLOCK = [FzDashboardBlock] as const;

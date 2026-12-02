import { CurrencyPipe } from '@angular/common';
import { Component, signal } from '@angular/core';
import { fzDataTable } from '../../../registry/ui/data-table';
import { FZ_GRID } from '../../../registry/ui/grid';
import { FZ_PAGINATION } from '../../../registry/ui/pagination';
import { FZ_CHECKBOX } from '../../../registry/ui/checkbox';
import { FZ_INPUT } from '../../../registry/ui/input';

interface Payment {
  id: number;
  name: string;
  email: string;
  status: 'Paid' | 'Pending' | 'Failed';
  amount: number;
}

const NAMES = ['Ada Byron', 'Alan Turing', 'Grace Hopper', 'Edsger Dijkstra', 'Barbara Liskov', 'Donald Knuth', 'Frances Allen', 'Ken Thompson', 'Margaret Hamilton', 'Niklaus Wirth', 'Radia Perlman', 'Tim Berners-Lee'];
const STATUSES = ['Paid', 'Pending', 'Failed'] as const;

@Component({
  imports: [CurrencyPipe, FZ_GRID, FZ_PAGINATION, FZ_CHECKBOX, FZ_INPUT],
  template: `
    <div class="flex w-full max-w-2xl flex-col gap-3">
      <input
        fzInput
        type="search"
        class="max-w-xs"
        placeholder="Filter payments…"
        aria-label="Filter payments"
        [value]="table.query()"
        (input)="table.query.set($any($event.target).value)"
      />
      <div class="overflow-x-auto rounded-md border">
        <table fzGrid aria-label="Payments" [(sort)]="table.sort">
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
            <th fzGridCell role="columnheader"><button fzGridSort="name">Name</button></th>
            <th fzGridCell role="columnheader"><button fzGridSort="email">Email</button></th>
            <th fzGridCell role="columnheader"><button fzGridSort="status">Status</button></th>
            <th fzGridCell role="columnheader" class="text-end!"><button fzGridSort="amount">Amount</button></th>
          </tr>
          @for (payment of table.rows(); track payment.id) {
            <tr fzGridRow class="last:border-b-0 aria-selected:bg-muted" [attr.aria-selected]="table.isSelected(payment)">
              <td fzGridCell>
                <input
                  type="checkbox"
                  fzCheckbox
                  fzGridCellWidget
                  [attr.aria-label]="'Select ' + payment.name"
                  [checked]="table.isSelected(payment)"
                  (change)="table.toggle(payment)"
                />
              </td>
              <td fzGridCell class="whitespace-nowrap">{{ payment.name }}</td>
              <td fzGridCell>{{ payment.email }}</td>
              <td fzGridCell>{{ payment.status }}</td>
              <td fzGridCell class="text-end! tabular-nums">{{ payment.amount | currency }}</td>
            </tr>
          } @empty {
            <tr fzGridRow>
              <td fzGridCell [colSpan]="5" class="h-24 text-center! text-muted-foreground">No results.</td>
            </tr>
          }
        </table>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <p role="status">{{ table.selectedRows().length }} selected, {{ table.filtered().length }} of {{ payments().length }} shown</p>
        <fz-pagination size="sm" label="Payment pages" [(page)]="table.page" [pageCount]="table.pageCount()" />
      </div>
    </div>
  `,
})
export class Demo {
  protected readonly payments = signal<Payment[]>(
    Array.from({ length: 24 }, (_, i) => {
      const name = NAMES[i % NAMES.length];
      return {
        id: i + 1,
        name,
        email: `${name.split(' ')[0].toLowerCase()}${i >= NAMES.length ? 2 : ''}@example.com`,
        status: STATUSES[(i * 7) % 3],
        amount: 40 + ((i * 137) % 900) + (i % 4) * 0.25,
      };
    }),
  );
  protected readonly table = fzDataTable({ data: this.payments, pageSize: 5, key: (p) => p.id });
}

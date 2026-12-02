import { computed, linkedSignal, signal } from '@angular/core';

export interface FzSort {
  column: string;
  direction: 'ascending' | 'descending';
}

export interface FzDataTableOptions<T> {
  /** The rows: a signal, or any function that reads signals. */
  data: () => readonly T[];
  /** Rows per page (default 10); `pageSize.set()` changes it later. */
  pageSize?: number;
  /** Keeps a row for the query. Default: a text or number field contains it, ignoring case and accents. */
  filter?: (row: NoInfer<T>, query: string) => boolean;
  /** What a column sorts by. Default: `row[column]` (numbers and dates by value, text in natural order). */
  sortValue?: (row: NoInfer<T>, column: string) => unknown;
  /** A row's identity, so the selection survives new data. Default: the row object itself. */
  key?: (row: NoInfer<T>) => unknown;
}

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const collator = new Intl.Collator(undefined, { numeric: true });

function compare(a: unknown, b: unknown) {
  const [x, y] = [a, b].map((v) => (v instanceof Date ? v.getTime() : v));
  return typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x ?? ''), String(y ?? ''));
}

/**
 * The state of a data table, as signals, for the markup you write: filter, sort, pages and row selection.
 * `table = fzDataTable({ data: this.payments, key: (p) => p.id })`, then bind `table.query`,
 * `[(sort)]="table.sort"` on `fzGrid` (or `fzTable`), `@for (row of table.rows(); …)` and
 * `<fz-pagination [(page)]="table.page" [pageCount]="table.pageCount()">`.
 * The page goes back to 1 when the query, sort or page size change, and stays in range when rows go away.
 */
export function fzDataTable<T>(options: FzDataTableOptions<T>) {
  const { data, key = (row: T) => row } = options;
  const sortValue = options.sortValue ?? ((row: T, column: string) => (row as Record<string, unknown>)[column]);
  const filter =
    options.filter ??
    ((row: T, query: string) =>
      Object.values(row as object).some((v) => (typeof v === 'string' || typeof v === 'number') && fold(String(v)).includes(query)));

  const query = signal('');
  const sort = signal<FzSort | undefined>(undefined);
  const pageSize = signal(options.pageSize ?? 10);
  const selection = signal<ReadonlySet<unknown>>(new Set());

  const filtered = computed(() => {
    const q = fold(query().trim());
    return q ? data().filter((row) => filter(row, q)) : data();
  });
  const sorted = computed(() => {
    const s = sort();
    if (!s) return filtered();
    const sign = s.direction === 'ascending' ? 1 : -1;
    return [...filtered()].sort((a, b) => sign * compare(sortValue(a, s.column), sortValue(b, s.column)));
  });
  const pageCount = computed(() => Math.max(1, Math.ceil(filtered().length / pageSize())));
  const page = linkedSignal<{ query: string; sort: FzSort | undefined; size: number; count: number }, number>({
    source: () => ({ query: query(), sort: sort(), size: pageSize(), count: pageCount() }),
    computation: (now, before) =>
      before && before.source.query === now.query && before.source.sort === now.sort && before.source.size === now.size
        ? Math.min(before.value, now.count)
        : 1,
  });
  const rows = computed(() => sorted().slice((page() - 1) * pageSize(), page() * pageSize()));

  const isSelected = (row: T) => selection().has(key(row));
  const select = (list: readonly T[], on: boolean) =>
    selection.update((set) => {
      const next = new Set(set);
      for (const row of list) on ? next.add(key(row)) : next.delete(key(row));
      return next;
    });
  const allSelected = computed(() => rows().length > 0 && rows().every(isSelected));

  return {
    query,
    sort,
    page,
    pageSize,
    pageCount,
    /** Rows that match the query, in data order. */
    filtered,
    /** The current page's rows, filtered and sorted. */
    rows,
    selection,
    /** Selected rows still in the data (the filter does not hide them). */
    selectedRows: computed(() => data().filter(isSelected)),
    /** Every row on this page is selected: the header checkbox's `checked`. */
    allSelected,
    /** Some rows on this page are selected, not all: its `indeterminate`. */
    someSelected: computed(() => !allSelected() && rows().some(isSelected)),
    isSelected,
    toggle: (row: T, on = !isSelected(row)) => select([row], on),
    /** Selects or clears the current page. */
    toggleAll: (on = !allSelected()) => select(rows(), on),
  };
}

export type FzDataTable<T> = ReturnType<typeof fzDataTable<T>>;

import { signal } from '@angular/core';
import { fzDataTable } from './data-table';

interface Row {
  id: number;
  name: string;
  size: number;
  added?: Date;
}

const rows = (names: string[]): Row[] => names.map((name, i) => ({ id: i + 1, name, size: (i * 7) % 10 }));

describe('fzDataTable', () => {
  it('filters on text and number fields, ignoring case and accents; empty query keeps everything', () => {
    const data = signal(rows(['Zoë', 'Ada', 'Chloé', 'Bob']));
    const t = fzDataTable({ data });
    t.query.set('  ZOE ');
    expect(t.filtered().map((r) => r.name)).toEqual(['Zoë']);
    t.query.set('CHLOE');
    expect(t.filtered().map((r) => r.name)).toEqual(['Chloé']);
    t.query.set('7'); // size of the second row
    expect(t.filtered().map((r) => r.name)).toEqual(['Ada']);
    t.query.set('');
    expect(t.filtered()).toBe(data());
  });

  it('sorts numbers by value, text in natural order, dates by time, both directions; unsorted keeps data order', () => {
    const data = signal<Row[]>([
      { id: 1, name: 'item 10', size: 3, added: new Date(2026, 1, 1) },
      { id: 2, name: 'item 9', size: 20, added: new Date(2025, 1, 1) },
      { id: 3, name: 'Item 1', size: 100, added: new Date(2027, 1, 1) },
    ]);
    const t = fzDataTable({ data });
    t.sort.set({ column: 'name', direction: 'ascending' });
    expect(t.rows().map((r) => r.id)).toEqual([3, 2, 1]);
    t.sort.set({ column: 'size', direction: 'descending' });
    expect(t.rows().map((r) => r.size)).toEqual([100, 20, 3]);
    t.sort.set({ column: 'added', direction: 'ascending' });
    expect(t.rows().map((r) => r.id)).toEqual([2, 1, 3]);
    t.sort.set(undefined);
    expect(t.rows().map((r) => r.id)).toEqual([1, 2, 3]);
    expect(data().map((r) => r.id)).toEqual([1, 2, 3]); // never sorts the data in place
  });

  it('custom filter and sortValue', () => {
    const data = signal(rows(['ab', 'b', 'abc']));
    const t = fzDataTable({
      data,
      filter: (row, query) => row.name.startsWith(query),
      sortValue: (row) => row.name.length,
    });
    t.query.set('A');
    expect(t.filtered().map((r) => r.name)).toEqual(['ab', 'abc']); // the query arrives folded
    t.sort.set({ column: 'any', direction: 'descending' });
    expect(t.rows().map((r) => r.name)).toEqual(['abc', 'ab']);
  });

  it('pages: slices the sorted rows; back to page 1 when the query, sort or size change; kept in range when rows go away', () => {
    const data = signal(rows(Array.from({ length: 23 }, (_, i) => `n${i}`)));
    const t = fzDataTable({ data, pageSize: 10 });
    expect(t.pageCount()).toBe(3);
    t.page.set(3);
    expect(t.rows().map((r) => r.id)).toEqual([21, 22, 23]);
    t.sort.set({ column: 'size', direction: 'ascending' });
    expect(t.page()).toBe(1);
    t.page.set(2);
    t.query.set('n1');
    expect(t.page()).toBe(1);
    t.query.set('');
    t.page.set(3);
    t.pageSize.set(5);
    expect([t.page(), t.pageCount()]).toEqual([1, 5]);
    t.page.set(5);
    data.update((list) => list.slice(0, 12)); // 3 pages left
    expect(t.page()).toBe(3);
    data.set([]);
    expect([t.page(), t.pageCount(), t.rows()]).toEqual([1, 1, []]);
  });

  it('selection: by key across new data, page-wide toggle, all and some for the header checkbox', () => {
    const data = signal(rows(['a', 'b', 'c', 'd', 'e']));
    const t = fzDataTable({ data, pageSize: 2, key: (r) => r.id });
    expect([t.allSelected(), t.someSelected()]).toEqual([false, false]);
    t.toggle(data()[0]);
    expect([t.allSelected(), t.someSelected()]).toEqual([false, true]);
    t.toggleAll(); // not all: selects the page
    expect(t.selectedRows().map((r) => r.name)).toEqual(['a', 'b']);
    expect([t.allSelected(), t.someSelected()]).toEqual([true, false]);
    t.page.set(2);
    expect(t.allSelected()).toBe(false);
    t.toggleAll();
    expect(t.selectedRows().map((r) => r.name)).toEqual(['a', 'b', 'c', 'd']);
    t.toggleAll(); // all on this page: clears only this page
    expect(t.selectedRows().map((r) => r.name)).toEqual(['a', 'b']);

    data.set(data().map((r) => ({ ...r }))); // new objects, same ids
    expect(t.isSelected(data()[0])).toBe(true);
    t.query.set('c'); // the filter does not hide selected rows from the count
    expect(t.selectedRows().length).toBe(2);
    data.update((list) => list.slice(1)); // a row that goes away is no longer selected
    expect(t.selectedRows().map((r) => r.name)).toEqual(['b']);
    t.toggle(data()[0], false);
    expect(t.selectedRows()).toEqual([]);
  });

  it('an empty page is never "all selected"', () => {
    const t = fzDataTable({ data: signal<Row[]>([]) });
    expect(t.allSelected()).toBe(false);
  });
});

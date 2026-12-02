import { TestBed } from '@angular/core/testing';
import { FzTableBlock } from './table-block';

async function setup() {
  const fixture = TestBed.createComponent(FzTableBlock);
  document.body.appendChild(fixture.nativeElement);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const block = fixture.componentInstance as unknown as { status: { set(v: string): void }; priority: { set(v: string): void } };
  const column = (n: number) => [...el.querySelectorAll(`tr td:nth-child(${n})`)].map((td) => td.textContent!.trim());
  const status = () => el.querySelector('[role=status]')!.textContent!.trim();
  const stable = () => fixture.whenStable();
  return { el, block, column, status, stable };
}

describe('FzTableBlock', () => {
  afterEach(() => (document.body.innerHTML = ''));

  it('filters by status and priority (narrowing the data) and by search; Clear filters resets all three', async () => {
    const { el, block, column, status, stable } = await setup();
    expect(status()).toBe('0 selected, 20 of 20 tasks');
    expect(column(2).length).toBe(10);

    block.status.set('Done');
    await stable();
    expect(new Set(column(4))).toEqual(new Set(['Done']));
    block.priority.set('High');
    await stable();
    expect(column(5).every((p) => p === 'High')).toBe(true);
    expect(column(3)).toEqual(['Review the pricing page', 'Plan the user interviews']);
    expect(status()).toBe('0 selected, 2 of 20 tasks');

    const search = el.querySelector<HTMLInputElement>('input[type=search]')!;
    search.value = 'zzz';
    search.dispatchEvent(new Event('input'));
    await stable();
    expect(column(1)).toEqual(['No tasks match these filters.']);

    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Clear filters')!.click();
    await stable();
    expect(status()).toBe('0 selected, 20 of 20 tasks');
    expect(search.value).toBe('');
    expect(document.activeElement).toBe(search); // not lost with the button
  });

  it('priority sorts by rank; Mark as done applies to the selected rows and clears the selection', async () => {
    const { el, column, status, stable } = await setup();
    const sortButton = (text: string) => [...el.querySelectorAll<HTMLButtonElement>('th button')].find((b) => b.textContent!.trim() === text)!;
    sortButton('Priority').click();
    await stable();
    expect(column(5)[0]).toBe('Low');
    sortButton('Priority').click();
    await stable();
    expect(column(5)[0]).toBe('High');

    const markDone = [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.trim() === 'Mark as done')!;
    expect(markDone.getAttribute('aria-disabled')).toBe('true'); // focusable, does nothing
    const before = column(4);
    markDone.click();
    await stable();
    expect(column(4)).toEqual(before);
    const rows = [...el.querySelectorAll<HTMLInputElement>('td input[type=checkbox]')].slice(0, 2);
    rows.forEach((r) => r.click());
    await stable();
    expect(status()).toBe('2 selected, 20 of 20 tasks');
    expect(markDone.getAttribute('aria-disabled')).toBeNull();
    markDone.click();
    await stable();
    expect(column(4).slice(0, 2)).toEqual(['Done', 'Done']);
    expect(status()).toBe('0 selected, 20 of 20 tasks');
  });
});

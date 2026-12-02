import { TestBed } from '@angular/core/testing';
import { FzDashboardBlock } from './dashboard-block';

describe('FzDashboardBlock', () => {
  afterEach(() => (document.body.innerHTML = ''));

  it('sidebar navigation sets aria-current and the heading; stats and recent orders render', async () => {
    const fixture = TestBed.createComponent(FzDashboardBlock);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const items = [...el.querySelectorAll<HTMLButtonElement>('[fzSidebarItem]')];
    expect(items.map((b) => b.textContent!.trim())).toEqual(['Overview', 'Orders', 'Products', 'Customers', 'Settings']);
    expect(items[0].getAttribute('aria-current')).toBe('page');
    expect(el.querySelector('h1')!.textContent).toBe('Overview');

    items[1].click();
    await fixture.whenStable();
    expect(items.map((b) => b.getAttribute('aria-current'))).toEqual([null, 'page', null, null, null]);
    expect(el.querySelector('h1')!.textContent).toBe('Orders');

    const stats = [...el.querySelectorAll('ul[aria-label="This month"] > li')].map((li) => li.textContent!.replace(/\s+/g, ' ').trim());
    expect(stats[0]).toBe('Revenue $45,231 +20.1% from last month');
    expect(stats[3]).toBe('Refunds $1,204 -2.5% from last month');
    expect(el.querySelectorAll('tbody tr').length).toBe(5);
    expect(el.querySelector('main')).toBeNull(); // the app shell owns the main landmark
  });
});

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { FormField, form } from '@angular/forms/signals';
import { FZ_AGENT, FzAgent, FzAgentChange } from './agent';
import { FZ_DATE_PICKER } from './calendar';
import { FZ_CHECKBOX } from './checkbox';
import { FZ_CHIPS } from './chips';
import { FZ_COMBOBOX } from './combobox';
import { FZ_GRID, FzSort } from './grid';
import { FZ_LISTBOX } from './listbox';
import { FZ_TREE, FzTreeNode } from './tree';
import { FZ_FIELD } from './field';
import { FZ_CONTEXT_MENU, FZ_MENU } from './menu';
import { FZ_MULTISELECT, FZ_SELECT } from './select';
import { FZ_TABS } from './tabs';

@Component({
  imports: [FZ_AGENT, FZ_FIELD, FormField, ReactiveFormsModule],
  template: `
    <div fzField>
      <label>Name</label>
      <input fzAgent [formField]="f.name" />
      <p fzFieldDescription>As on your card.</p>
    </div>
    <label>Password <input fzAgent type="password" value="hunter2" /></label>
    <input fzAgent type="number" aria-label="Seats" min="1" max="9" [formControl]="seats" />
    <label><input fzAgent type="checkbox" [formField]="f.news" /> Product news</label>
    <label><input fzAgent type="checkbox" role="switch" disabled /> Beta</label>
    <label><input fzAgent type="radio" name="plan" value="free" checked /> Free</label>
    <label><input fzAgent type="radio" name="plan" value="pro" /> Pro</label>
    <select fzAgent aria-label="Country">
      <option value="it">Italy</option>
      <option value="fr">France</option>
    </select>
    <button fzAgent type="button" (click)="pressed.set(pressed() + 1)">Save</button>
    @if (f.news().value()) {
      <input fzAgent aria-label="Topics" />
    }
    <div data-agent-hidden><input fzAgent aria-label="Internal" /></div>
    <div inert><input fzAgent aria-label="Behind" /></div>
    <div data-agent-confirm><button fzAgent type="button">Delete</button></div>
    <button fzAgent type="button" aria-label="Save">💾</button>
  `,
})
class Host {
  readonly model = signal({ name: '', news: false });
  readonly f = form(this.model);
  readonly seats = new FormControl<number | null>(null);
  readonly pressed = signal(0);
}

async function setup(allow: FzAgent['allow'] = () => true) {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const agent = TestBed.inject(FzAgent);
  agent.allow = allow;
  const node = (label: string) => agent.snapshot().nodes.find((n) => n.label === label)!;
  return { fixture, host: fixture.componentInstance, agent, node };
}

describe('FzAgent', () => {
  it('lists reachable controls in page order with their name, state and actions', async () => {
    const { agent, node } = await setup();
    const nodes = agent.snapshot().nodes;
    expect(nodes.map((n) => n.label)).toEqual(['Name', 'Password', 'Seats', 'Product news', 'Beta', 'Free', 'Pro', 'Country', 'Save', 'Delete', 'Save']);
    expect(new Set(nodes.map((n) => n.ref)).size).toBe(nodes.length);
    expect(node('Name')).toMatchObject({ kind: 'textbox', description: 'As on your card.', state: { value: '' }, actions: ['set', 'clear'] });
    expect(node('Seats')).toMatchObject({ kind: 'spinbutton', state: { value: '', min: 1, max: 9 } });
    expect(node('Product news')).toMatchObject({ kind: 'checkbox', state: { checked: false }, actions: ['check', 'uncheck', 'toggle'] });
    expect(node('Beta')).toMatchObject({ kind: 'switch', state: { checked: false, disabled: true }, actions: [] });
    expect(node('Free')).toMatchObject({ kind: 'radio', state: { checked: true, group: 'plan' }, actions: ['check'] });
    expect(node('Country')).toMatchObject({ kind: 'combobox', state: { value: 'Italy', options: ['Italy', 'France'] } });
    expect(node('Delete')).toMatchObject({ kind: 'button', confirm: true, actions: ['press'] });
  });

  it('never reads a secret: a password says only whether it is filled', async () => {
    const { node } = await setup();
    const password = node('Password');
    expect(password).toMatchObject({ secret: true, state: { filled: true } });
    expect(JSON.stringify(password)).not.toContain('hunter2');
  });

  it('runs steps through the DOM, so Signal Forms and Reactive Forms see the values', async () => {
    const { agent, host, fixture } = await setup();
    const save = agent.snapshot().nodes.find((n) => n.label === 'Save')!.ref; // two are called Save: the first
    const result = await agent.act({
      steps: [
        { ref: 'Name', action: 'set', args: { value: 'Ada' } },
        { ref: 'seats', action: 'set', args: { value: 3 } },
        { ref: 'Product news', action: 'check' },
        { ref: 'Pro', action: 'check' },
        { ref: 'Country', action: 'select', args: { value: 'France' } },
        { ref: save, action: 'press' },
      ],
    });
    expect(result.ok).toBe(true);
    expect(result.done).toBe(6);
    expect(host.model()).toEqual({ name: 'Ada', news: true });
    expect(host.f.name().touched()).toBe(true);
    expect(host.seats.value).toBe(3);
    expect(host.pressed()).toBe(1);
    expect(result.results.map((n) => n.state['value'] ?? n.state['checked'])).toEqual(['Ada', '3', true, true, 'France', undefined]);
    expect(fixture.nativeElement.querySelector('select').value).toBe('fr');
  });

  it('waits for the page between steps: a step reaches a control the previous one revealed', async () => {
    const { agent } = await setup();
    const result = await agent.act({
      steps: [
        { ref: 'Product news', action: 'check' },
        { ref: 'Topics', action: 'set', args: { value: 'Releases' } },
      ],
    });
    expect(result).toMatchObject({ ok: true, done: 2 });
  });

  it('fails clearly and stops at the first error, keeping the steps already done', async () => {
    const { agent, host } = await setup();
    const result = await agent.act({
      steps: [
        { ref: 'Name', action: 'set', args: { value: 'Ada' } },
        { ref: 'Save', action: 'press' },
        { ref: 'Name', action: 'clear' },
      ],
    });
    expect(result).toMatchObject({ ok: false, done: 1, error: { step: 1, code: 'ambiguous' } });
    expect(result.error!.candidates!.map((c) => c.label)).toEqual(['Save', 'Save']);
    expect(host.model().name).toBe('Ada');

    const errors = async (step: object) => (await agent.act({ steps: [step as never] })).error;
    expect(await errors({ ref: 'Nope', action: 'press' })).toMatchObject({ code: 'not-found' });
    expect(await errors({ ref: 'Internal', action: 'set', args: { value: 'x' } })).toMatchObject({ code: 'not-found' });
    expect(await errors({ ref: 'Behind', action: 'set', args: { value: 'x' } })).toMatchObject({ code: 'not-found' });
    expect(await errors({ ref: 'Beta', action: 'check' })).toMatchObject({ code: 'unsupported', message: '"Beta" (switch) takes nothing while disabled.' });
    expect(await errors({ ref: 'Name', action: 'press' })).toMatchObject({ code: 'unsupported', message: '"Name" (textbox) takes set, clear.' });
    expect(await errors({ ref: 'Seats', action: 'set', args: { value: 'many' } })).toMatchObject({ code: 'invalid' });
    expect(await errors({ ref: 'Country', action: 'select', args: { value: 'Spain' } })).toMatchObject({ code: 'invalid', message: 'No option "Spain". Options: Italy, France.' });
    expect(await errors({ ref: 'Name', action: 'set' })).toMatchObject({ code: 'invalid' });
    expect((await agent.act({} as never)).error).toMatchObject({ code: 'invalid' });
  });

  it('asks allow before every step; without it nothing runs', async () => {
    const { agent, host, node } = await setup();
    agent.allow = undefined;
    expect((await agent.act({ steps: [{ ref: 'Name', action: 'set', args: { value: 'Ada' } }] })).error).toMatchObject({ code: 'denied' });
    expect(host.model().name).toBe('');

    const allow = vi.fn((check: { node: { confirm?: true } }) => !check.node.confirm);
    agent.allow = allow;
    const result = await agent.act({ steps: [{ ref: 'Product news', action: 'check' }, { ref: 'Delete', action: 'press' }] });
    expect(result).toMatchObject({ ok: false, done: 1, error: { step: 1, code: 'denied' } });
    expect(allow).toHaveBeenCalledTimes(2);
    expect(allow.mock.calls[1][0]).toMatchObject({ step: { ref: 'Delete' }, node: node('Delete') });

    agent.allow = () => {
      throw new Error('boom');
    };
    expect((await agent.act({ steps: [{ ref: 'Name', action: 'clear' }] })).error).toMatchObject({ code: 'denied' });
  });

  it('an abort stops the run, even while allow is waiting for a person', async () => {
    const { agent, host } = await setup();
    const controller = new AbortController();
    let seen: AbortSignal | undefined;
    agent.allow = (_, { signal }) => {
      seen = signal;
      return new Promise((resolve) => setTimeout(() => resolve(true), 10));
    };
    const run = agent.act({ steps: [{ ref: 'Name', action: 'set', args: { value: 'Ada' } }] }, { signal: controller.signal });
    controller.abort();
    expect(await run).toMatchObject({ ok: false, done: 0, error: { code: 'aborted' } });
    expect(seen).toBe(controller.signal);
    expect(host.model().name).toBe('');
  });

  it('reports changes with their source, once per real change', async () => {
    const { agent, fixture } = await setup();
    const changes: FzAgentChange[] = [];
    const stop = agent.subscribe((c) => changes.push(c));
    await agent.act({ steps: [{ ref: 'Name', action: 'set', args: { value: 'Ada' } }] });

    const news = fixture.nativeElement.querySelector('input[type=checkbox]') as HTMLInputElement;
    news.click();
    expect(changes.map((c) => [c.node.label, c.source])).toEqual([
      ['Name', 'agent'],
      ['Product news', 'user'],
    ]);
    expect(changes[1].node.state['checked']).toBe(true);

    stop();
    news.click();
    expect(changes.length).toBe(2);
  });

  it('forgets a control once it is destroyed', async () => {
    const { agent, fixture } = await setup();
    fixture.destroy();
    expect(agent.snapshot().nodes).toEqual([]);
  });
});

// Aria components, driven through their roles as a person (or a CDK harness) would: no component imports agent.ts.
@Component({
  imports: [FZ_AGENT, FZ_COMBOBOX, FZ_CONTEXT_MENU, FZ_FIELD, FZ_MENU, FZ_MULTISELECT, FZ_SELECT, FZ_TABS],
  template: `
    <div fzField>
      <label>Plan</label>
      <fz-select fzAgent [(value)]="plan" placeholder="Pick one">
        <fz-select-item value="free" label="Free" />
        <fz-select-item value="pro" label="Pro" />
        <fz-select-item value="team" label="Team" disabled />
      </fz-select>
    </div>
    <fz-multiselect fzAgent aria-label="Fruits" [(value)]="fruits">
      <fz-select-item value="apple" label="Apple" />
      <fz-select-item value="kiwi" label="Kiwi" />
    </fz-multiselect>
    <label for="country">Country</label>
    <input id="country" fzAgent fzCombobox [options]="countries" [(value)]="country" />
    <div fzTabs>
      <ul fzTabList fzAgent aria-label="Settings" [(selectedTab)]="tab">
        <li fzTab value="account">Account</li>
        <li fzTab value="password">Password</li>
        <li fzTab value="billing" disabled>Billing</li>
      </ul>
      <div fzTabPanel value="account"><ng-template ngTabContent>Account</ng-template></div>
      <div fzTabPanel value="password"><ng-template ngTabContent>Password</ng-template></div>
      <div fzTabPanel value="billing"><ng-template ngTabContent>Billing</ng-template></div>
    </div>
    <button fzAgent [fzMenuTrigger]="file.menu">File</button>
    <div fzMenu #file="fzMenu" (itemSelected)="action.set($event)">
      <div fzMenuItem value="new">New file</div>
      <div fzMenuItem value="share" [submenu]="share.menu">Share</div>
      <div fzMenuItem value="delete" [disabled]="true">Delete</div>
    </div>
    <div fzAgent [fzContextMenu]="ctx" tabindex="0" aria-label="Canvas">Right-click here</div>
    <div fzMenu #ctx="fzMenu" (itemSelected)="action.set($event)">
      <div fzMenuItem value="reload">Reload</div>
      <div fzMenuItem value="inspect" [disabled]="true">Inspect</div>
    </div>
    <div fzAgent [fzContextMenu]="row" tabindex="0">A file   row</div>
    <div fzMenu #row="fzMenu"><div fzMenuItem value="open">Open</div></div>
    <div fzMenu #share="fzMenu" (itemSelected)="action.set($event)">
      <div fzMenuItem value="email">Email</div>
    </div>
  `,
})
class AriaHost {
  readonly plan = signal<string | undefined>(undefined);
  readonly fruits = signal<string[]>([]);
  readonly country = signal('');
  readonly countries = ['Spain', 'Sweden', 'Italy'];
  readonly tab = signal<string | undefined>('account');
  readonly action = signal<string | undefined>(undefined);
}

describe('FzAgent with Aria components', () => {
  // jsdom has no popover API: these stubs make the CDK insert menus inline, as browsers do (see menu.spec.ts).
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  beforeAll(() => ['showPopover', 'hidePopover', 'togglePopover'].forEach((m) => (proto[m] ??= () => {})));
  afterEach(() => (document.body.innerHTML = ''));

  async function aria() {
    const fixture = TestBed.createComponent(AriaHost);
    await fixture.whenStable();
    const agent = TestBed.inject(FzAgent);
    agent.allow = () => true;
    const node = (label: string) => agent.snapshot().nodes.find((n) => n.label === label)!;
    const act = (ref: string, action: string, value?: string | string[]) => agent.act({ steps: [{ ref, action, args: { value } } as never] });
    return { fixture, host: fixture.componentInstance, agent, node, act };
  }

  it('describes them by role, with the value a person sees', async () => {
    const { node } = await aria();
    // closed: the options come from data-options, the items are not in the DOM
    expect(node('Plan')).toMatchObject({ kind: 'combobox', state: { value: '', options: ['Free', 'Pro', 'Team'] }, actions: ['select', 'deselect'] });
    expect(node('Fruits').state['options']).toEqual(['Apple', 'Kiwi']);
    expect(node('Canvas')).toMatchObject({ kind: 'contextmenu', state: {}, actions: ['choose'] });
    expect(node('A file row')).toMatchObject({ kind: 'contextmenu' }); // no label: named by what it shows
    expect(node('Country')).toMatchObject({ kind: 'combobox', state: { value: '' }, actions: ['set', 'clear', 'select'] });
    expect(node('Settings')).toMatchObject({ kind: 'tablist', state: { value: 'Account', options: ['Account', 'Password', 'Billing'] }, actions: ['select'] });
    expect(node('File')).toMatchObject({ kind: 'button', state: { expanded: false }, actions: ['press', 'choose'] });
  });

  it('a select opens, takes the option and closes', async () => {
    const { host, node, act } = await aria();
    expect(await act('Plan', 'select', 'Pro')).toMatchObject({ ok: true, results: [{ state: { value: 'Pro' } }] });
    expect(host.plan()).toBe('pro');
    const expanded = () => document.querySelector('fz-select')!.getAttribute('aria-expanded');
    expect(expanded()).toBe('false'); // closed again

    expect((await act('Plan', 'select', 'Team')).error).toMatchObject({ code: 'invalid', message: '"Team" is disabled.' });
    expect((await act('Plan', 'select', 'Gold')).error).toMatchObject({ message: 'No option "Gold". Options: Free, Pro, Team.' });
    expect((await act('Plan', 'deselect', 'Pro')).error).toMatchObject({ message: 'deselect is only for lists with many choices.' });
    expect(expanded()).toBe('false');
    expect(host.plan()).toBe('pro');
  });

  it('a multiselect adds and removes options, only when it changes something', async () => {
    const { host, act } = await aria();
    await act('Fruits', 'select', 'Kiwi');
    await act('Fruits', 'select', 'Apple');
    await act('Fruits', 'select', 'Apple');
    expect([...host.fruits()].sort()).toEqual(['apple', 'kiwi']);
    await act('Fruits', 'deselect', 'Kiwi');
    expect(host.fruits()).toEqual(['apple']);
  });

  it('a combobox input types to filter, then picks the option', async () => {
    const { host, act } = await aria();
    expect(await act('Country', 'select', 'Sweden')).toMatchObject({ ok: true });
    expect(host.country()).toBe('Sweden');
    expect((await act('Country', 'select', 'Narnia')).error).toMatchObject({ message: 'No option "Narnia".' });
    await act('Country', 'set', 'Atlantis'); // free text stays possible
    expect(host.country()).toBe('Atlantis');
  });

  it('tabs: selects by label, never a disabled tab', async () => {
    const { host, node, act } = await aria();
    expect(await act('Settings', 'select', 'Password')).toMatchObject({ ok: true });
    expect(host.tab()).toBe('password');
    expect(node('Settings').state['value']).toBe('Password');
    expect((await act('Settings', 'select', 'Billing')).error).toMatchObject({ message: '"Billing" is disabled.' });
    expect((await act('Settings', 'select', 'Admin')).error).toMatchObject({ message: 'No tab "Admin". Tabs: Account, Password, Billing.' });
  });

  it('a menu: opens and chooses an item, through submenus by path', async () => {
    const { host, node, act } = await aria();
    expect(await act('File', 'choose', 'New file')).toMatchObject({ ok: true });
    expect(host.action()).toBe('new');
    expect(node('File').state['expanded']).toBe(false);

    expect(await act('File', 'choose', ['Share', 'Email'])).toMatchObject({ ok: true });
    expect(host.action()).toBe('email');
    expect((await act('File', 'choose', 'Delete')).error).toMatchObject({ message: '"Delete" is disabled.' });
    expect(node('File').state['expanded']).toBe(false);
  });

  it('a context menu: right-clicks the area and chooses the item', async () => {
    const { host, act } = await aria();
    expect(await act('Canvas', 'choose', 'Reload')).toMatchObject({ ok: true });
    expect(host.action()).toBe('reload');
    expect((await act('Canvas', 'choose', 'Inspect')).error).toMatchObject({ message: '"Inspect" is disabled.' });
    expect(document.querySelector('[data-context-menu] [aria-expanded=true]')).toBeNull();
  });

  it('reports a person\'s pick on an Aria component as a user change', async () => {
    const { fixture, agent } = await aria();
    const changes: FzAgentChange[] = [];
    agent.subscribe((c) => changes.push(c));
    const password = fixture.nativeElement.querySelectorAll('[role=tab]')[1] as HTMLElement;
    password.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    password.click();
    await fixture.whenStable();
    expect(changes.map((c) => [c.node.label, c.node.state['value'], c.source])).toEqual([['Settings', 'Password', 'user']]);
  });
});

@Component({
  imports: [FZ_AGENT, FZ_CHECKBOX, FZ_CHIPS, FZ_DATE_PICKER, FZ_FIELD, FZ_GRID, FZ_LISTBOX, FZ_TREE],
  template: `
    <ul fzListbox fzAgent multi [(value)]="fruits" aria-label="Fruits">
      @for (f of ['Apple', 'Kiwi', 'Mango']; track f) {
        <li fzOption [value]="f" [label]="f">{{ f }}</li>
      }
    </ul>
    <ul fzListbox fzAgent multi selectionMode="explicit" [(value)]="colors" aria-label="Colors">
      @for (c of ['Red', 'Blue']; track c) {
        <li fzOption [value]="c" [label]="c">{{ c }}</li>
      }
    </ul>
    <fz-chip-listbox fzAgent multiple [(value)]="diet" aria-label="Diet">
      <fz-chip value="vegan" label="Vegan" />
      <fz-chip value="halal" label="Halal" disabled />
    </fz-chip-listbox>
    <div fzField>
      <label>Tags</label>
      <fz-chip-input fzAgent [(value)]="tags" />
    </div>
    <fz-tree fzAgent [nodes]="files" [(value)]="file" aria-label="Files" />
    <table fzGrid fzAgent aria-label="Payments">
      <tr fzGridRow>
        <th fzGridCell role="columnheader"></th>
        <th fzGridCell role="columnheader">Name</th>
        <th fzGridCell role="columnheader">Status</th>
      </tr>
      @for (p of payments; track p.name) {
        <tr fzGridRow>
          <td fzGridCell>
            <input type="checkbox" fzCheckbox fzGridCellWidget [attr.aria-label]="'Select ' + p.name" [checked]="picked().includes(p.name)" (change)="toggle(p.name)" />
          </td>
          <td fzGridCell>{{ p.name }}</td>
          <td fzGridCell>{{ p.status }}</td>
        </tr>
      }
    </table>
    <div fzField>
      <label>Due</label>
      <fz-date-picker fzAgent [(value)]="due" [min]="min" [dateDisabled]="sunday" />
    </div>
  `,
})
class MoreHost {
  readonly fruits = signal<string[]>(['Apple']);
  readonly colors = signal<string[]>([]);
  readonly diet = signal<string[]>([]);
  readonly tags = signal<string[]>(['urgent']);
  readonly file = signal<string[]>([]);
  readonly files: FzTreeNode<string>[] = [
    {
      value: 'src',
      label: 'src',
      children: [
        { value: 'app', label: 'app', children: [{ value: 'main', label: 'main.ts' }, { value: 'app-readme', label: 'README.md' }] },
        { value: 'readme', label: 'README.md' },
      ],
    },
    { value: 'license', label: 'LICENSE' },
  ];
  readonly payments = [
    { name: 'Ada', status: 'Paid' },
    { name: 'Grace', status: 'Pending' },
    { name: 'Alan', status: 'Paid' },
  ];
  readonly picked = signal<string[]>([]);
  readonly due = signal<Date | null>(new Date(2026, 2, 3));
  readonly min = new Date(2026, 0, 1);
  readonly sunday = (d: Date) => d.getDay() === 0;
  toggle(name: string) {
    this.picked.update((list) => (list.includes(name) ? list.filter((n) => n !== name) : [...list, name]));
  }
}

describe('FzAgent with lists, trees, grids, chips and dates', () => {
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  beforeAll(() => ['showPopover', 'hidePopover', 'togglePopover'].forEach((m) => (proto[m] ??= () => {})));
  afterEach(() => (document.body.innerHTML = ''));

  async function more() {
    const fixture = TestBed.createComponent(MoreHost);
    await fixture.whenStable();
    const agent = TestBed.inject(FzAgent);
    agent.allow = () => true;
    const node = (label: string) => agent.snapshot().nodes.find((n) => n.label === label)!;
    const act = (ref: string, action: string, value?: string | string[]) => agent.act({ steps: [{ ref, action, args: { value } } as never] });
    return { fixture, host: fixture.componentInstance, agent, node, act };
  }

  it('describes them, a component host standing for the control inside it', async () => {
    const { node } = await more();
    expect(node('Fruits')).toMatchObject({ kind: 'listbox', state: { value: ['Apple'], options: ['Apple', 'Kiwi', 'Mango'] }, actions: ['select', 'deselect'] });
    expect(node('Diet')).toMatchObject({ kind: 'listbox', state: { value: [], options: ['Vegan', 'Halal'] } });
    expect(node('Tags')).toMatchObject({ kind: 'tags', state: { value: ['urgent'] }, actions: ['add', 'remove'] });
    expect(node('Files')).toMatchObject({ kind: 'tree', state: { value: '', options: ['src', 'LICENSE'] }, actions: ['select', 'expand', 'collapse'] });
    expect(node('Payments')).toMatchObject({
      kind: 'grid',
      state: { columns: ['', 'Name', 'Status'], rows: ['Ada | Paid', 'Grace | Pending', 'Alan | Paid'], selected: [] },
    });
    expect(node('Due')).toMatchObject({ kind: 'date', state: { value: '2026-03-03' }, actions: ['set'] });
  });

  it('a list with many choices adds and removes, whether a click follows focus or toggles', async () => {
    const { host, act } = await more();
    await act('Fruits', 'select', 'Kiwi');
    expect(host.fruits()).toEqual(['Apple', 'Kiwi']); // a plain click would have replaced Apple
    await act('Fruits', 'deselect', 'Apple');
    expect(host.fruits()).toEqual(['Kiwi']);
    await act('Colors', 'select', 'Red');
    await act('Colors', 'select', 'Blue');
    expect(host.colors()).toEqual(['Red', 'Blue']);
    await act('Diet', 'select', 'Vegan');
    expect(host.diet()).toEqual(['vegan']);
    expect((await act('Diet', 'select', 'Halal')).error).toMatchObject({ message: '"Halal" is disabled.' });
  });

  it('a tree: selects by path, expanding the parents on the way; a label must be unique among the items shown', async () => {
    const { host, node, act } = await more();
    expect(await act('Files', 'select', ['src', 'app', 'main.ts'])).toMatchObject({ ok: true });
    expect(host.file()).toEqual(['main']);
    expect(node('Files').state).toMatchObject({ value: 'src / app / main.ts' });
    expect((await act('Files', 'select', 'README.md')).error).toMatchObject({ message: '"README.md" is in 2 places: src / app / README.md, src / README.md. Use the path.' });
    expect(await act('Files', 'select', 'src / README.md')).toMatchObject({ ok: true }); // a path as the snapshot lists it
    expect(host.file()).toEqual(['readme']);
    expect(await act('Files', 'collapse', 'src')).toMatchObject({ ok: true });
    expect(node('Files').state['options']).toEqual(['src', 'LICENSE']);
    expect((await act('Files', 'expand', 'LICENSE')).error).toMatchObject({ message: '"LICENSE" has no children.' });
    expect((await act('Files', 'select', 'main.ts')).error).toMatchObject({ code: 'invalid', message: expect.stringContaining('Expand a parent') });
  });

  it('a grid row, by the text of one of its cells: its checkbox is clicked', async () => {
    const { host, node, act } = await more();
    expect(await act('Payments', 'select', 'Grace')).toMatchObject({ ok: true });
    expect(host.picked()).toEqual(['Grace']);
    expect(node('Payments').state['selected']).toEqual(['Grace | Pending']);
    expect((await act('Payments', 'select', 'Paid')).error).toMatchObject({ message: '2 rows match "Paid": Ada | Paid; Alan | Paid. Use a cell only one row has.' });
    await act('Payments', 'select', 'Alan | Paid');
    await act('Payments', 'deselect', 'Grace');
    expect(host.picked()).toEqual(['Alan']);
  });

  it('a tag input: types and presses Enter to add, clicks the remove button', async () => {
    const { host, act } = await more();
    await act('Tags', 'add', 'billing');
    expect(host.tags()).toEqual(['urgent', 'billing']);
    await act('Tags', 'remove', 'urgent');
    expect(host.tags()).toEqual(['billing']);
    expect((await act('Tags', 'remove', 'nope')).error).toMatchObject({ message: 'No tag "nope". Tags: billing.' });
  });

  it('a date picker: opens, moves to the month and picks the day; refuses what it does not allow', async () => {
    const { host, node, act } = await more();
    expect(await act('Due', 'set', '2027-05-14')).toMatchObject({ ok: true, results: [{ state: { value: '2027-05-14' } }] });
    expect(host.due()).toEqual(new Date(2027, 4, 14));
    expect(node('Due').state['expanded']).toBeUndefined();
    expect((await act('Due', 'set', '2025-12-01')).error).toMatchObject({ message: '2025-12-01 is outside the dates it allows.' });
    expect((await act('Due', 'set', '2027-05-16')).error).toMatchObject({ message: '2027-05-16 cannot be picked.' }); // a Sunday
    expect((await act('Due', 'set', 'tomorrow')).error).toMatchObject({ message: 'set needs args.value as a date: YYYY-MM-DD.' });
    expect(document.querySelector('[role=dialog]')).toBeNull();
    expect(host.due()).toEqual(new Date(2027, 4, 14));
  });
});

@Component({
  imports: [FZ_AGENT, FZ_CHECKBOX, FZ_GRID, FZ_MENU, FZ_SELECT],
  template: `
    <table fzGrid fzAgent aria-label="Team" [(sort)]="sort">
      <tr fzGridRow>
        <th fzGridCell role="columnheader"><input type="checkbox" fzCheckbox fzGridCellWidget aria-label="Select all" (change)="all.set(true)" /></th>
        <th fzGridCell role="columnheader"><button fzGridSort="name">Name</button></th>
        <th fzGridCell role="columnheader">City</th>
        <th fzGridCell role="columnheader">Active</th>
        <th fzGridCell role="columnheader">Role</th>
        <th fzGridCell role="columnheader">Pin</th>
        <th fzGridCell role="columnheader" data-agent-hidden>Salary</th>
        <th fzGridCell role="columnheader"></th>
      </tr>
      @for (p of people(); track p.name) {
        <tr fzGridRow>
          <td fzGridCell><input type="checkbox" fzCheckbox fzGridCellWidget [attr.aria-label]="'Select ' + p.name" /></td>
          <td fzGridCell>{{ p.name }}</td>
          <td fzGridCell [disabled]="p.name === 'Alan'">
            <input
              fzGridCellInput
              widgetType="editable"
              [attr.aria-label]="p.name + ' city'"
              [value]="p.city"
              (activated)="log('start')"
              (change)="log(p.name + ' ' + $any($event.target).value)"
              (deactivated)="log('stop')"
            />
          </td>
          <td fzGridCell><input type="checkbox" fzCheckbox fzGridCellWidget [attr.aria-label]="p.name + ' active'" [checked]="p.active" (change)="log('active ' + p.name)" /></td>
          <td fzGridCell>
            <fz-select fzGridCellWidget [attr.aria-label]="p.name + ' role'" [value]="p.role" (valueChange)="log(p.name + ' ' + $event)">
              <fz-select-item value="dev" label="Developer" />
              <fz-select-item value="pm" label="Manager" />
            </fz-select>
          </td>
          <td fzGridCell><input type="password" fzGridCellWidget [attr.aria-label]="p.name + ' pin'" value="hunter2" /></td>
          <td fzGridCell data-agent-hidden>90000</td>
          <td fzGridCell>
            <button fzGridCellWidget (click)="log('edit ' + p.name)">Edit</button>
            <span data-agent-confirm><button (click)="log('delete ' + p.name)">Delete</button></span>
            <button [fzMenuTrigger]="more.menu" aria-label="More"></button>
            <div fzMenu #more="fzMenu" (itemSelected)="log($event + ' ' + p.name)"><div fzMenuItem value="archive">Archive</div><div fzMenuItem value="fire" data-agent-confirm>Fire</div></div>
          </td>
        </tr>
      }
    </table>
    <div data-agent-secret>
      <fz-select fzAgent aria-label="Diagnosis" value="flu"><fz-select-item value="flu" label="Flu" /></fz-select>
    </div>
  `,
})
class GridHost {
  readonly sort = signal<FzSort | undefined>(undefined);
  readonly all = signal(false);
  readonly people = signal([
    { name: 'Ada', city: 'London', active: true, role: 'dev' },
    { name: 'Alan', city: 'Wilmslow', active: false, role: 'pm' },
  ]);
  readonly logged: string[] = [];
  log(entry: string) {
    this.logged.push(entry);
  }
}

describe('FzAgent with grid cells', () => {
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  beforeAll(() => ['showPopover', 'hidePopover', 'togglePopover'].forEach((m) => (proto[m] ??= () => {})));
  afterEach(() => (document.body.innerHTML = ''));

  async function team() {
    const fixture = TestBed.createComponent(GridHost);
    await fixture.whenStable();
    const agent = TestBed.inject(FzAgent);
    agent.allow = () => true;
    const grid = () => agent.snapshot().nodes.find((n) => n.label === 'Team')!;
    const act = (action: string, args: object) => agent.act({ steps: [{ ref: 'Team', action, args } as never] });
    return { host: fixture.componentInstance, agent, grid, act };
  }

  it('shows what each cell holds, never what is secret or hidden', async () => {
    const { agent, grid } = await team();
    expect(grid().state).toMatchObject({
      columns: ['', 'Name', 'City', 'Active', 'Role', 'Pin', '', ''],
      rows: ['Ada | London | checked | Developer | EditDelete', 'Alan | Wilmslow | unchecked | Manager | EditDelete'],
      selected: [], // Active is data, not the row's selection
      headerControls: ['Select all: check, uncheck, toggle', 'Name: press'],
      cellControls: ['City: set, clear', 'Active: check, uncheck, toggle', 'Role: select, deselect', 'Pin: set, clear', 'Edit: press', 'Delete: press', 'More: press, choose'],
    });
    expect(JSON.stringify(agent.snapshot())).not.toMatch(/hunter2|90000|Salary/);
    const diagnosis = agent.snapshot().nodes.find((n) => n.label === 'Diagnosis')!;
    expect(diagnosis).toMatchObject({ secret: true, state: { filled: true } });
    expect(diagnosis.state['value']).toBeUndefined();
  });

  it('edits a cell as a person would: starts editing, types, leaves', async () => {
    const { host, act } = await team();
    expect(await act('set', { row: 'Ada', column: 'City', value: 'Rome' })).toMatchObject({
      ok: true,
      results: [{ kind: 'textbox', label: 'Ada city', state: { value: 'Rome' } }],
    });
    expect(host.logged).toEqual(['start', 'Ada Rome', 'stop']);
  });

  it('uses any other control in a cell, with the actions that control takes', async () => {
    const { host, act } = await team();
    await act('check', { row: 'Alan', column: 'Active' });
    await act('select', { row: 'Ada', column: 'Role', value: 'Manager' });
    await act('press', { row: 'Alan', column: 'Edit' });
    await act('choose', { row: 'Ada', column: 'More', value: 'Archive' });
    expect(host.logged).toEqual(['active Alan', 'Ada pm', 'edit Alan', 'archive Ada']);
    await act('press', { column: 'Name' }); // no row: the header
    expect(host.sort()).toEqual({ column: 'name', direction: 'ascending' });
    await act('check', { column: 'Select all' });
    expect(host.all()).toBe(true);
  });

  it('selecting a row uses its own checkbox, not one that holds data', async () => {
    const { host, grid, act } = await team();
    await act('select', { value: 'Alan' });
    expect(grid().state['selected']).toEqual([(grid().state['rows'] as string[])[1]]);
    expect(host.logged).toEqual([]);
  });

  it('allow sees the control in the cell, so a guarded one asks a person', async () => {
    const { host, agent, act } = await team();
    agent.allow = ({ node }) => !node.confirm;
    expect((await act('press', { row: 'Ada', column: 'Delete' })).error).toMatchObject({ code: 'denied', message: 'Not allowed: press "Delete".' });
    expect(await act('press', { row: 'Ada', column: 'Edit' })).toMatchObject({ ok: true });
    // a guarded menu item is known only after allow: refused, whatever allow said
    expect((await act('choose', { row: 'Ada', column: 'More', value: 'Fire' })).error).toMatchObject({ message: expect.stringContaining('"Fire" needs a person') });
    expect(host.logged).toEqual(['edit Ada']);
  });

  it('finds the row again after allow: the one approved, not the one now in its place', async () => {
    const { host, agent, act } = await team();
    agent.allow = () => {
      host.people.update((p) => p.filter((x) => x.name !== 'Ada'));
      return Promise.resolve().then(() => TestBed.tick()).then(() => true);
    };
    expect((await act('press', { row: 'Ada', column: 'Edit' })).error).toMatchObject({ code: 'invalid', message: expect.stringContaining('No row has "Ada"') });
    expect(host.logged).toEqual([]);
  });

  it('says what is wrong with a cell', async () => {
    const { act } = await team();
    const message = async (action: string, args: object) => (await act(action, args)).error?.message;
    expect(await message('set', { row: 'Alan', column: 'City', value: 'x' })).toBe('"Alan city" (textbox) takes nothing while disabled.');
    expect(await message('press', { row: 'Ada', column: 'City' })).toBe('"Ada city" (textbox) takes set, clear.');
    expect(await message('set', { row: 'Ada', column: 'Name', value: 'x' })).toBe('No control "Name" in the row "Ada". Controls: Select Ada, City, Active, Role, Pin, Edit, Delete, More.');
    expect(await message('set', { row: 'Ada', column: 'Salary', value: 'x' })).toContain('No control "Salary"');
    expect(await message('set', { row: 'Nobody', column: 'City', value: 'x' })).toContain('No row has "Nobody"');
    expect(await message('set', { row: 'Ada', value: 'x' })).toContain('args.column');
    expect(await message('set', { value: 'x' })).toContain('args.row and args.column');
  });
});

@Component({
  imports: [FZ_AGENT, FZ_LISTBOX, FZ_MENU, FZ_TABS],
  template: `
    <div fzTabs><ul fzTabList fzAgent aria-label="Settings" [(selectedTab)]="tab">
      <li fzTab value="general">General</li>
      <li fzTab value="danger" data-agent-confirm>Danger zone</li>
      <li fzTab value="staff" data-agent-hidden>Staff only</li>
    </ul>
    @for (t of ['general', 'danger', 'staff']; track t) { <div fzTabPanel [value]="t"></div> }
    </div>
    <ul fzListbox fzAgent [(value)]="plan" aria-label="Plan">
      <li fzOption value="free" label="Free">Free</li>
      <li fzOption value="pro" label="Pro" data-agent-confirm>Pro</li>
      <li fzOption value="internal" label="Internal" data-agent-hidden>Internal</li>
    </ul>
    <select fzAgent aria-label="Access">
      <option value="read">Read</option>
      <option value="admin" data-agent-confirm>Admin</option>
      <option value="root" data-agent-hidden>Root</option>
    </select>
    <button fzAgent [fzMenuTrigger]="file.menu">File</button>
    <div fzMenu #file="fzMenu" (itemSelected)="action.set($event)">
      <div fzMenuItem value="erase" data-agent-confirm>Erase</div>
      <div fzMenuItem value="debug" data-agent-hidden>Debug</div>
    </div>
  `,
})
class GuardedHost {
  readonly tab = signal<string | undefined>('general');
  readonly plan = signal<string[]>(['free']);
  readonly action = signal<string | undefined>(undefined);
}

describe('FzAgent with one guarded item in a control', () => {
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  beforeAll(() => ['showPopover', 'hidePopover', 'togglePopover'].forEach((m) => (proto[m] ??= () => {})));
  afterEach(() => (document.body.innerHTML = ''));

  const GUARDED = [['Settings', 'Danger zone'], ['Plan', 'Pro'], ['Access', 'Admin'], ['Access', 'admin']];
  const HIDDEN_ITEMS = [['Settings', 'Staff only'], ['Plan', 'Internal'], ['Access', 'Root'], ['Access', 'root']];

  async function guarded(allow: FzAgent['allow']) {
    const fixture = TestBed.createComponent(GuardedHost);
    await fixture.whenStable();
    const agent = TestBed.inject(FzAgent);
    agent.allow = allow;
    const act = (ref: string, action: string, value: string) => agent.act({ steps: [{ ref, action, args: { value } } as never] });
    const state = () => [fixture.componentInstance.tab(), fixture.componentInstance.plan()[0], fixture.nativeElement.querySelector('select').value];
    return { host: fixture.componentInstance, agent, act, state };
  }

  it('allow is told which step needs a person, and only that one', async () => {
    const { act, state } = await guarded(({ node }) => !node.confirm);
    for (const [ref, item] of GUARDED) expect((await act(ref, 'select', item)).error, item).toMatchObject({ code: 'denied' });
    expect(state()).toEqual(['general', 'free', 'read']);
    expect(await act('Settings', 'select', 'General')).toMatchObject({ ok: true });
    expect(await act('Plan', 'select', 'Free')).toMatchObject({ ok: true });
  });

  it('an approved item is selected', async () => {
    const { act, state } = await guarded(() => true);
    for (const [ref, item] of GUARDED) expect(await act(ref, 'select', item), item).toMatchObject({ ok: true });
    expect(state()).toEqual(['danger', 'pro', 'admin']);
  });

  it('a hidden item is neither listed nor reachable', async () => {
    const { host, agent, act, state } = await guarded(() => true);
    expect(JSON.stringify(agent.snapshot())).not.toMatch(/Staff|Internal|Root/);
    for (const [ref, item] of HIDDEN_ITEMS) {
      const { error } = await act(ref, 'select', item);
      expect(error, item).toMatchObject({ code: 'invalid', message: expect.stringMatching(/^No (tab|option)/) });
      expect(error!.message.split('. ')[1]).not.toMatch(/Staff|Internal|Root/);
    }
    expect((await act('File', 'choose', 'Debug')).error).toMatchObject({ message: 'No item "Debug". Items: Erase.' });
    expect((await act('File', 'choose', 'Erase')).error).toMatchObject({ message: expect.stringContaining('"Erase" needs a person') });
    expect(host.action()).toBeUndefined();
    expect(state()).toEqual(['general', 'free', 'read']);
  });
});

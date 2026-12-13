import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { FormField, form } from '@angular/forms/signals';
import { FZ_AGENT, FzAgent, FzAgentChange } from './agent';
import { FZ_FIELD } from './field';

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
    expect(node('Country')).toMatchObject({ kind: 'combobox', state: { value: 'it', options: [{ value: 'it', label: 'Italy' }, { value: 'fr', label: 'France' }] } });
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
    expect(result.results.map((n) => n.state['value'] ?? n.state['checked'])).toEqual(['Ada', '3', true, true, 'fr', undefined]);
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

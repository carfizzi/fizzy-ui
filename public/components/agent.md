# Agent bridge

> Lets an AI agent read and use the controls of your page, step by step, under your rules.

`npx fizzy-ui add agent` copies `agent.ts` into `src/app/ui/`.

## Usage

```ts
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormField, email, form, required } from '@angular/forms/signals';
import { FZ_AGENT, FzAgent, FzAgentChange } from './ui/agent';
import { FZ_BUTTON } from './ui/button';
import { FZ_FIELD } from './ui/field';
import { FZ_INPUT } from './ui/input';
import { FZ_LABEL } from './ui/label';
import { FZ_SELECT } from './ui/select';
import { FZ_TEXTAREA } from './ui/textarea';

const STEPS = `{
  "steps": [
    { "ref": "Name", "action": "set", "args": { "value": "Ada Lovelace" } },
    { "ref": "Email", "action": "set", "args": { "value": "ada@example.com" } },
    { "ref": "Frequency", "action": "select", "args": { "value": "Monthly" } },
    { "ref": "Subscribe", "action": "press" }
  ]
}`;

@Component({
  imports: [FormField, FZ_AGENT, FZ_BUTTON, FZ_FIELD, FZ_INPUT, FZ_LABEL, FZ_SELECT, FZ_TEXTAREA],
  template: `
    <div class="grid w-full gap-6 md:grid-cols-2">
      <!-- The app: fzAgent puts each control within an agent's reach. -->
      <div class="grid content-start gap-4">
        <div fzField>
          <label fzLabel>Name</label>
          <input fzInput fzAgent autocomplete="name" [formField]="f.name" />
        </div>
        <div fzField>
          <label fzLabel>Email</label>
          <input fzInput fzAgent type="email" autocomplete="email" [formField]="f.email" />
          @if (f.email().touched() && f.email().invalid()) {
            <p fzFieldError>Enter an email address like name&#64;example.com.</p>
          }
        </div>
        <div fzField>
          <label fzLabel>Frequency</label>
          <fz-select fzAgent [formField]="f.frequency">
            <fz-select-item value="weekly" label="Weekly" />
            <fz-select-item value="monthly" label="Monthly" />
          </fz-select>
        </div>
        <!-- An agent may press it only after a person says yes. -->
        <div data-agent-confirm>
          <button fzButton fzAgent type="button" (click)="subscribe()">Subscribe</button>
        </div>
        <p role="status" class="text-sm text-muted-foreground">{{ status() }}</p>
      </div>

      <!-- Stands in for the agent: a model would send these steps. -->
      <section aria-labelledby="agent-console" class="grid content-start gap-3 rounded-lg border p-4">
        <h3 id="agent-console" class="text-sm font-medium">Agent</h3>
        <div fzField>
          <label fzLabel>Steps</label>
          <textarea fzTextarea rows="8" spellcheck="false" class="font-mono text-xs" [value]="steps()" (input)="steps.set($any($event.target).value)"></textarea>
        </div>
        <div class="flex gap-2">
          <button fzButton variant="outline" type="button" (click)="snapshot()">Snapshot</button>
          <button fzButton type="button" (click)="run()">Run</button>
        </div>
        @if (asking(); as ask) {
          <div class="grid gap-2 rounded-md border p-3">
            <p role="status" class="text-sm">The agent wants to {{ ask.what }}.</p>
            <div class="flex gap-2">
              <button fzButton size="sm" type="button" (click)="ask.answer(true)">Allow</button>
              <button fzButton size="sm" variant="outline" type="button" (click)="ask.answer(false)">Deny</button>
            </div>
          </div>
        }
        <pre role="region" aria-label="Agent output" tabindex="0" class="max-h-72 overflow-auto rounded-md bg-muted p-3 text-xs">{{ output() }}</pre>
        <ul aria-label="Changes" class="grid gap-1 text-xs text-muted-foreground">
          @for (change of changes(); track $index) {
            <li>{{ change.source }}: {{ change.node.label }} → {{ change.node.state['value'] }}</li>
          }
        </ul>
      </section>
    </div>
  `,
})
export class Demo {
  protected readonly model = signal({ name: '', email: '', frequency: 'weekly' });
  protected readonly f = form(this.model, (p) => {
    required(p.email);
    email(p.email);
  });
  protected readonly status = signal('');
  protected readonly steps = signal(STEPS);
  protected readonly output = signal('Snapshot shows what the agent sees.');
  protected readonly changes = signal<FzAgentChange[]>([]);
  protected readonly asking = signal<{ what: string; answer: (yes: boolean) => void } | null>(null);
  private readonly agent = inject(FzAgent);

  constructor() {
    // The app's policy: anything, except what sits in data-agent-confirm, which a person approves.
    this.agent.allow = ({ step, node }, { signal }) => !node.confirm || this.ask(`${step.action} “${node.label}”`, signal);
    const stop = this.agent.subscribe((change) => this.changes.update((list) => [...list.slice(-4), change]));
    inject(DestroyRef).onDestroy(() => {
      stop();
      this.agent.allow = undefined;
    });
  }

  protected subscribe() {
    const { name, email, frequency } = this.model();
    this.status.set(this.f().valid() ? `Subscribed ${name || email}, ${frequency}.` : 'Check the email first.');
  }

  protected snapshot() {
    this.output.set(JSON.stringify(this.agent.snapshot(), null, 2));
  }

  protected async run() {
    let request;
    try {
      request = JSON.parse(this.steps());
    } catch {
      this.output.set('The steps are not valid JSON.');
      return;
    }
    this.output.set(JSON.stringify(await this.agent.act(request), null, 2));
  }

  private ask(what: string, signal: AbortSignal) {
    return new Promise<boolean>((resolve) => {
      const answer = (yes: boolean) => {
        this.asking.set(null);
        resolve(yes);
      };
      this.asking.set({ what, answer });
      signal.addEventListener('abort', () => answer(false), { once: true });
    });
  }
}
```

## Accessibility

- Agents see what people see: each control by its accessible name (the same label a screen reader reads), its hints and errors (aria-describedby), and nothing that is hidden, inert or aria-hidden (the page behind a modal).
- Steps act as a person would, through the DOM (the pointer events of a click, typing then leaving the field), so forms, validation, Aria components and your listeners run as usual: a select opens and its option is clicked, a menu item is chosen through its submenus, a date picker moves to the month and the day is clicked, a grid cell is edited by row and column.
- Nothing runs without your allow policy. Put data-agent-confirm around what a person must approve, data-agent-hidden around what agents must not reach (a whole control, or one tab, option, menu item or grid row); passwords, card numbers and one-time codes are never read.

## Source

https://raw.githubusercontent.com/carfizzi/fizzy-ui/main/registry/ui/agent.ts (the file `add` copies; its doc comments describe the inputs)

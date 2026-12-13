import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormField, form, required } from '@angular/forms/signals';
import type Anthropic from '@anthropic-ai/sdk';
import { FZ_AGENT, FzAgent, FzAgentStep } from '../../../registry/ui/agent';
import { FZ_BUTTON } from '../../../registry/ui/button';
import { FZ_DATE_PICKER } from '../../../registry/ui/calendar';
import { FZ_CHIPS } from '../../../registry/ui/chips';
import { FZ_FIELD } from '../../../registry/ui/field';
import { FZ_INPUT } from '../../../registry/ui/input';
import { FZ_LABEL } from '../../../registry/ui/label';
import { FZ_SELECT } from '../../../registry/ui/select';

const TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: 'snapshot',
    description: 'Lists the controls on the page: ref, kind, label, state, actions, and description (hints and validation errors).',
    strict: true,
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'act',
    description:
      'Runs steps on the controls, in order, and stops at the first error. Each step names a control by ref or label and one of its actions. ' +
      'args.value is the text to set (a date as YYYY-MM-DD) or the label of the option to select or deselect; press takes no args.',
    strict: true,
    input_schema: {
      type: 'object',
      properties: {
        steps: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              ref: { type: 'string' },
              action: { type: 'string', enum: ['set', 'clear', 'select', 'deselect', 'press'] },
              args: { type: 'object', properties: { value: { type: 'string' } }, additionalProperties: false },
            },
            required: ['ref', 'action'],
            additionalProperties: false,
          },
        },
      },
      required: ['steps'],
      additionalProperties: false,
    },
  },
];
const MAX_TURNS = 10;

interface Entry {
  from: 'You' | 'Claude' | 'Step' | 'Note';
  text: string;
}

@Component({
  selector: 'app-agent-example',
  imports: [FormField, FZ_AGENT, FZ_BUTTON, FZ_CHIPS, FZ_DATE_PICKER, FZ_FIELD, FZ_INPUT, FZ_LABEL, FZ_SELECT],
  template: `
    <div class="grid gap-8 md:grid-cols-2">
      <!-- The app. fzAgent puts each control within Claude's reach. -->
      <section aria-labelledby="booking-title" class="grid content-start gap-4">
        <h2 id="booking-title" class="font-semibold">Booking</h2>
        <div fzField>
          <label fzLabel>Guest name</label>
          <input fzInput fzAgent autocomplete="off" [formField]="booking.guest" />
          @if (booking.guest().touched() && booking.guest().invalid()) {
            <p fzFieldError>Enter the guest's name.</p>
          }
        </div>
        <div fzField>
          <label fzLabel>Room</label>
          <fz-select fzAgent [formField]="booking.room" placeholder="Pick a room">
            <fz-select-item value="single" label="Single" />
            <fz-select-item value="double" label="Double" />
            <fz-select-item value="suite" label="Suite" />
          </fz-select>
        </div>
        <div fzField>
          <label fzLabel>Arrival</label>
          <fz-date-picker fzAgent [formField]="booking.arrival" />
        </div>
        <div fzField>
          <label fzLabel>Extras</label>
          <fz-chip-listbox fzAgent [formField]="booking.extras" multiple>
            <fz-chip value="breakfast" label="Breakfast" />
            <fz-chip value="parking" label="Parking" />
            <fz-chip value="late" label="Late checkout" />
          </fz-chip-listbox>
        </div>
        <!-- Claude may press it only after a person says yes. -->
        <div data-agent-confirm>
          <button fzButton fzAgent type="button" (click)="book()">Book</button>
        </div>
        <p role="status" class="text-sm text-muted-foreground">{{ booked() }}</p>
      </section>

      <!-- The assistant. Its own controls have no fzAgent: Claude can't see them, the key included. -->
      <section aria-labelledby="chat-title" class="grid content-start gap-4">
        <h2 id="chat-title" class="font-semibold">Assistant</h2>
        <div role="log" aria-labelledby="chat-title" tabindex="0" class="grid max-h-80 gap-2 overflow-auto text-sm empty:hidden">
          @for (entry of entries(); track $index) {
            <p [class.text-muted-foreground]="entry.from === 'Step'"><span class="font-medium">{{ entry.from }}:</span> {{ entry.text }}</p>
          }
        </div>
        @if (asking(); as ask) {
          <div class="grid gap-2 rounded-md border p-3">
            <p role="status" class="text-sm">Claude wants to {{ ask.what }}.</p>
            <div class="flex gap-2">
              <button fzButton size="sm" type="button" (click)="ask.answer(true)">Allow</button>
              <button fzButton size="sm" variant="outline" type="button" (click)="ask.answer(false)">Deny</button>
            </div>
          </div>
        }
        <form class="grid gap-4" (submit)="$event.preventDefault(); send(key.value, message)">
          <div fzField>
            <label fzLabel>Claude API key</label>
            <input #key fzInput type="password" required autocomplete="off" placeholder="sk-ant-…" />
            <p fzFieldDescription>Kept in this page's memory and sent only to Anthropic, which bills each message to it.</p>
          </div>
          <div fzField>
            <label fzLabel>Message</label>
            <input #message fzInput required autocomplete="off" value="A double room for Ada Lovelace from next Friday, with breakfast. Book it." />
          </div>
          <div class="flex gap-2">
            <!-- aria-disabled, not disabled: the button keeps focus while Claude works -->
            <button fzButton type="submit" [attr.aria-disabled]="running() ? true : null">Send</button>
            @if (running()) {
              <button fzButton variant="outline" type="button" (click)="stop()">Stop</button>
            }
          </div>
        </form>
      </section>
    </div>
  `,
})
export class AgentExample {
  private readonly model = signal({ guest: '', room: '', arrival: null as Date | null, extras: [] as string[] });
  protected readonly booking = form(this.model, (p) => {
    required(p.guest);
    required(p.room);
    required(p.arrival);
  });
  protected readonly booked = signal('');
  protected readonly entries = signal<Entry[]>([]);
  protected readonly asking = signal<{ what: string; answer: (yes: boolean) => void } | null>(null);
  protected readonly running = signal(false);
  private readonly agent = inject(FzAgent);
  private history: Anthropic.Beta.BetaMessageParam[] = [];
  private abort?: AbortController;

  constructor() {
    // The app's policy: every step is fine, except what sits in data-agent-confirm, which a person approves.
    this.agent.allow = ({ step, node }, { signal }) => {
      const what = [step.action, `“${node.label}”`, step.args?.value && `→ ${step.args.value}`].filter(Boolean).join(' ');
      this.say('Step', what);
      return !node.confirm || this.ask(what, signal);
    };
    inject(DestroyRef).onDestroy(() => {
      this.stop();
      this.agent.allow = undefined;
    });
  }

  protected book() {
    const { guest, room, arrival } = this.model();
    this.booked.set(this.booking().valid() ? `Booked: ${guest}, ${room} room, ${arrival!.toDateString()}.` : 'Fill in the guest, the room and the arrival first.');
  }

  protected stop() {
    this.abort?.abort();
  }

  protected async send(apiKey: string, message: HTMLInputElement) {
    if (this.running()) return;
    const { signal } = (this.abort = new AbortController());
    this.running.set(true);
    this.say('You', message.value);
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    try {
      // In your app, call Claude from your server: a key in the browser belongs to whoever opens the page.
      const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
      // Kept only when the turn ends well: a tool call without its result would break the next request.
      this.history = await this.turn(client, [...this.history, { role: 'user', content: message.value }], signal);
      message.value = '';
    } catch (error) {
      this.say(
        'Note',
        signal.aborted ? 'Stopped.'
        : error instanceof Anthropic.AuthenticationError ? 'The API key is not valid.'
        : error instanceof Anthropic.RateLimitError ? 'Too many requests: try again in a moment.'
        : error instanceof Anthropic.APIConnectionError ? 'Could not reach Anthropic: check your connection.'
        : error instanceof Anthropic.APIError ? `The request failed: ${error.message}`
        : `Something went wrong: ${error instanceof Error ? error.message : error}`,
      );
    } finally {
      this.running.set(false);
    }
  }

  /** One message from the person: Claude reads the page and acts on it until it has an answer. */
  private async turn(client: Anthropic, messages: Anthropic.Beta.BetaMessageParam[], signal: AbortSignal) {
    const today = new Date().toLocaleDateString('en', { dateStyle: 'full' });
    for (let i = 0; i < MAX_TURNS; i++) {
      const response = await client.beta.messages.create(
        {
          model: 'claude-opus-5-5',
          max_tokens: 16000,
          output_config: { effort: 'low' },
          // if a safety check declines the request, another model answers it
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system:
            `You help a person fill in the form on this page. Today is ${today}. Take a snapshot first, then act. ` +
            'Never invent a value they did not give: ask for it. Press Book only when they ask to book. ' +
            'If a step is denied, the person said no: do not retry it. Reply in their language, in one or two plain sentences.',
          tools: TOOLS,
          messages,
        },
        { signal },
      );
      messages = [...messages, { role: 'assistant', content: response.content }];
      const text = response.content.flatMap((b) => (b.type === 'text' ? b.text : [])).join('\n').trim();
      if (text) this.say('Claude', text);
      if (response.stop_reason === 'refusal') throw new Error('Claude declined this request.');
      if (response.stop_reason === 'max_tokens') throw new Error('the answer was cut off.');
      const calls = response.content.filter((b) => b.type === 'tool_use');
      if (!calls.length) return messages;

      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const call of calls) {
        const result = call.name === 'act' ? await this.agent.act(call.input as { steps: FzAgentStep[] }, { signal }) : this.agent.snapshot();
        signal.throwIfAborted();
        results.push({ type: 'tool_result', tool_use_id: call.id, content: JSON.stringify(result), is_error: 'ok' in result && !result.ok });
      }
      messages = [...messages, { role: 'user', content: results }];
    }
    throw new Error(`no answer after ${MAX_TURNS} rounds.`);
  }

  private say(from: Entry['from'], text: string) {
    this.entries.update((list) => [...list, { from, text }]);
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

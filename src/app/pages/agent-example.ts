import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormField, form, required } from '@angular/forms/signals';
import { FZ_AGENT, FzAgent, FzAgentStep } from '../../../registry/ui/agent';
import { FZ_ALERT } from '../../../registry/ui/alert';
import { FZ_BUTTON } from '../../../registry/ui/button';
import { FZ_DATE_PICKER } from '../../../registry/ui/calendar';
import { FZ_CHIPS } from '../../../registry/ui/chips';
import { FZ_FIELD } from '../../../registry/ui/field';
import { FZ_INPUT } from '../../../registry/ui/input';
import { FZ_LABEL } from '../../../registry/ui/label';
import { FZ_SELECT } from '../../../registry/ui/select';
import { PROVIDERS } from './agent-providers';

const MAX_TURNS = 10;

interface Entry {
  /** You, the model's name, Step or Note. */
  from: string;
  text: string;
}

@Component({
  selector: 'app-agent-example',
  imports: [FormField, FZ_AGENT, FZ_ALERT, FZ_BUTTON, FZ_CHIPS, FZ_DATE_PICKER, FZ_FIELD, FZ_INPUT, FZ_LABEL, FZ_SELECT],
  template: `
    <div class="grid gap-8 md:grid-cols-2">
      <!-- The app. fzAgent puts each control within the model's reach. -->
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
        <!-- The model may press it only after a person says yes. -->
        <div data-agent-confirm>
          <button fzButton fzAgent type="button" (click)="book()">Book</button>
        </div>
        <p role="status" class="text-sm text-muted-foreground">{{ booked() }}</p>
      </section>

      <!-- The assistant. Its own controls have no fzAgent: the model can't see them, the key included. -->
      <section aria-labelledby="chat-title" class="grid content-start gap-4">
        <h2 id="chat-title" class="font-semibold">Assistant</h2>
        <div role="log" aria-labelledby="chat-title" tabindex="0" class="grid max-h-80 gap-2 overflow-auto text-sm empty:hidden">
          @for (entry of entries(); track $index) {
            <p [class.text-muted-foreground]="entry.from === 'Step'"><span class="font-medium">{{ entry.from }}:</span> {{ entry.text }}</p>
          }
        </div>
        @if (asking(); as ask) {
          <div class="grid gap-2 rounded-md border p-3">
            <p role="status" class="text-sm">{{ provider().name }} wants to {{ ask.what }}.</p>
            <div class="flex gap-2">
              <button fzButton size="sm" type="button" (click)="ask.answer(true)">Allow</button>
              <button fzButton size="sm" variant="outline" type="button" (click)="ask.answer(false)">Deny</button>
            </div>
          </div>
        }
        <form class="grid gap-4" (submit)="$event.preventDefault(); send(key.value, message)">
          <div fzField>
            <label fzLabel>Model</label>
            <fz-select [value]="provider().name" (valueChange)="change($event); key.value = ''" [disabled]="running()">
              @for (p of providers; track p.name) {
                <fz-select-item [value]="p.name" [label]="p.name + ' (' + p.company + ')'" />
              }
            </fz-select>
            <p fzFieldDescription>{{ provider().model }}</p>
          </div>
          <!-- on the page from the start: read in order, not announced -->
          <div fzAlert [role]="null">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" />
            </svg>
            <p fzAlertTitle>What happens to your key</p>
            <div fzAlertDescription>
              <ul class="list-disc space-y-1 ps-4">
                <li>It goes from your browser straight to {{ provider().company }}, with your messages and what the form contains. This site has no server and never receives it.</li>
                <li>It is not saved: reloading the page or choosing another model clears it.</li>
                <li>{{ provider().company }} bills your account for each message. Use a key with a low spending limit, and delete it when you are done.</li>
              </ul>
            </div>
          </div>
          <div fzField>
            <label fzLabel>{{ provider().company }} API key</label>
            <input #key fzInput type="password" required autocomplete="off" />
            <p fzFieldDescription>Sent only to {{ provider().company }}, never saved.</p>
          </div>
          <div fzField>
            <label fzLabel>Message</label>
            <input #message fzInput required autocomplete="off" value="A double room for Ada Lovelace from next Friday, with breakfast. Book it." />
          </div>
          <div class="flex gap-2">
            <!-- aria-disabled, not disabled: the button keeps focus while the model works -->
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
  protected readonly providers = PROVIDERS;
  private readonly name = signal(PROVIDERS[0].name);
  protected readonly provider = computed(() => PROVIDERS.find((p) => p.name === this.name())!);
  private readonly agent = inject(FzAgent);
  private history: unknown[] = [];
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

  /** Each provider has its own message format, so another one starts a new conversation. */
  protected change(name: string | undefined) {
    if (!name || name === this.name()) return;
    this.name.set(name);
    if (this.history.length) this.say('Note', `New conversation with ${name}.`);
    this.history = [];
  }

  protected stop() {
    this.abort?.abort();
  }

  protected async send(apiKey: string, message: HTMLInputElement) {
    if (this.running()) return;
    const { signal } = (this.abort = new AbortController());
    this.running.set(true);
    this.say('You', message.value);
    try {
      // Kept only when the turn ends well: a tool call without its result would break the next request.
      this.history = await this.turn(apiKey, [...this.history, { role: 'user', content: message.value }], signal);
      message.value = '';
    } catch (error) {
      this.say('Note', signal.aborted ? 'Stopped.' : error instanceof Error ? error.message : String(error));
    } finally {
      this.running.set(false);
    }
  }

  /** One message from the person: the model reads the page and acts on it until it has an answer. */
  private async turn(apiKey: string, messages: unknown[], signal: AbortSignal) {
    const provider = this.provider();
    const system =
      `You help a person fill in the form on this page. Today is ${new Date().toLocaleDateString('en', { dateStyle: 'full' })}. ` +
      'Take a snapshot first, then act. Never invent a value they did not give: ask for it. Press Book only when they ask to book. ' +
      'If a step is denied, the person said no: do not retry it. Reply in their language, in one or two plain sentences.';
    for (let i = 0; i < MAX_TURNS; i++) {
      // In your app this call goes through your server: a key in the browser belongs to whoever opens the page.
      const reply = await provider.ask({ apiKey, system, messages, signal });
      messages = [...messages, ...reply.messages];
      if (reply.text.trim()) this.say(provider.name, reply.text.trim());
      if (!reply.calls.length) {
        if (!reply.text.trim()) throw new Error(`${provider.name} gave no answer.`);
        return messages;
      }
      const results = [];
      for (const call of reply.calls) {
        const result = call.name === 'act' ? await this.agent.act(call.input as { steps: FzAgentStep[] }, { signal }) : this.agent.snapshot();
        signal.throwIfAborted();
        results.push({ call, output: JSON.stringify(result), failed: 'ok' in result && !result.ok });
      }
      messages = [...messages, ...provider.results(results)];
    }
    throw new Error(`No answer after ${MAX_TURNS} rounds.`);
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

import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, input, signal } from '@angular/core';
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
import { FZ_TEXTAREA } from '../../../registry/ui/textarea';
import { PROVIDERS } from './agent-providers';

const MAX_TURNS = 10;

interface Entry {
  /** You, the model's name, Step or Note. */
  from: string;
  text: string;
}

@Component({
  selector: 'app-agent-example',
  imports: [FormField, FZ_AGENT, FZ_ALERT, FZ_BUTTON, FZ_CHIPS, FZ_DATE_PICKER, FZ_FIELD, FZ_INPUT, FZ_LABEL, FZ_SELECT, FZ_TEXTAREA],
  template: `
    <div class="grid gap-6 md:grid-cols-2">
      <section aria-labelledby="setup-title" class="grid gap-4 rounded-lg border p-6 md:col-span-2 md:grid-cols-2 md:gap-x-8">
        <h2 id="setup-title" class="font-semibold md:col-span-2">1. Choose a model</h2>
        <div class="grid content-start gap-4">
          <div fzField>
            <label fzLabel>Model</label>
            <fz-select [value]="provider().name" (valueChange)="change($event); key.value = ''" [disabled]="running()">
              @for (p of providers; track p.name) {
                <fz-select-item [value]="p.name" [label]="p.name + ' (' + p.company + ')'" />
              }
            </fz-select>
            <p fzFieldDescription>{{ provider().model }}</p>
          </div>
          <div fzField>
            <label fzLabel>{{ provider().company }} API key</label>
            <!-- form: it belongs to the chat's form, which can't be sent without it -->
            <input #key form="agent-chat" fzInput type="password" required autocomplete="off" />
            <p fzFieldDescription>Sent only to {{ provider().company }}, never saved.</p>
          </div>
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
      </section>

      <!-- The assistant. Its own controls have no fzAgent: the model can't see them, the key included. -->
      <section aria-labelledby="chat-title" class="flex flex-col gap-4 rounded-lg border p-6">
        <h2 id="chat-title" class="font-semibold">2. Ask the assistant</h2>
        <div role="log" aria-labelledby="chat-title" tabindex="0" class="flex max-h-96 min-h-40 flex-1 flex-col gap-2 overflow-auto rounded-md text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
          @for (entry of entries(); track $index) {
            <p [class]="look(entry)"><span class="font-medium">{{ entry.from }}:</span> {{ entry.text }}</p>
          } @empty {
            <p class="text-muted-foreground">Ask for a booking in your own words. The assistant fills in the app, one field at a time, and asks you before it books.</p>
          }
        </div>
        @if (asking(); as ask) {
          <div data-ask class="grid scroll-my-20 gap-2 rounded-md border p-3">
            <p role="status" class="text-sm">{{ provider().name }} wants to {{ ask.what }}.</p>
            <div class="flex gap-2">
              <button fzButton size="sm" type="button" (click)="ask.answer(true)">Allow</button>
              <button fzButton size="sm" variant="outline" type="button" (click)="ask.answer(false)">Deny</button>
            </div>
          </div>
        }
        <form #chat id="agent-chat" class="grid gap-4" (submit)="$event.preventDefault(); send(key.value, message)">
          <div fzField>
            <label fzLabel>Message</label>
            <textarea
              #message
              fzTextarea
              rows="3"
              required
              (keydown.enter)="sendOnEnter($any($event), chat)"
            >A double room for Ada Lovelace from next Friday, with breakfast. Book it.</textarea>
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

      <!-- The app. fzAgent puts each control within the model's reach; data-acting marks the one it is using. -->
      <section
        aria-labelledby="booking-title"
        class="grid content-start gap-5 rounded-lg border bg-muted/40 p-6 [&>[data-acting]]:rounded-md [&>[data-acting]]:outline-2 [&>[data-acting]]:outline-offset-4 [&>[data-acting]]:outline-ring [&>div]:scroll-my-20"
      >
        <h2 id="booking-title" class="font-semibold">3. Watch it fill in the app</h2>
        <div fzField [attr.data-acting]="acting() === 'Guest name' ? '' : null">
          <label fzLabel>Guest name</label>
          <input fzInput fzAgent autocomplete="off" [formField]="booking.guest" />
          @if (booking.guest().touched() && booking.guest().invalid()) {
            <p fzFieldError>Enter the guest's name.</p>
          }
        </div>
        <div fzField [attr.data-acting]="acting() === 'Room' ? '' : null">
          <label fzLabel>Room</label>
          <fz-select fzAgent [formField]="booking.room" placeholder="Pick a room">
            <fz-select-item value="single" label="Single" />
            <fz-select-item value="double" label="Double" />
            <fz-select-item value="suite" label="Suite" />
          </fz-select>
        </div>
        <div fzField [attr.data-acting]="acting() === 'Arrival' ? '' : null">
          <label fzLabel>Arrival</label>
          <fz-date-picker fzAgent [formField]="booking.arrival" />
        </div>
        <div fzField [attr.data-acting]="acting() === 'Extras' ? '' : null">
          <label fzLabel>Extras</label>
          <fz-chip-listbox fzAgent [formField]="booking.extras" multiple>
            <fz-chip value="breakfast" label="Breakfast" />
            <fz-chip value="parking" label="Parking" />
            <fz-chip value="late" label="Late checkout" />
          </fz-chip-listbox>
        </div>
        <!-- The model may press it only after a person says yes. -->
        <div data-agent-confirm class="justify-self-start" [attr.data-acting]="acting() === 'Book' ? '' : null">
          <button fzButton fzAgent type="button" (click)="book()">Book</button>
        </div>
        <p role="status" class="text-sm">{{ booked() }}</p>
      </section>
    </div>
  `,
})
export class AgentExample {
  /** Milliseconds each field is marked before the model uses it: steps run at once, too fast to follow. */
  readonly pace = input(700);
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
  /** The label of the control the model is using. */
  protected readonly acting = signal('');
  protected readonly providers = PROVIDERS;
  private readonly name = signal(PROVIDERS[0].name);
  protected readonly provider = computed(() => PROVIDERS.find((p) => p.name === this.name())!);
  private readonly agent = inject(FzAgent);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly el: HTMLElement = inject(ElementRef).nativeElement;
  private history: unknown[] = [];
  private abort?: AbortController;

  constructor() {
    // The app's policy: every step is fine, except what sits in data-agent-confirm, which a person approves.
    this.agent.allow = async ({ step, node }, { signal }) => {
      const what = [step.action, `“${node.label}”`, step.args?.value && `→ ${step.args.value}`].filter(Boolean).join(' ');
      this.say('Step', what);
      this.acting.set(node.label);
      this.show('[data-acting]');
      await this.pause(signal);
      return !node.confirm || this.ask(what, signal);
    };
    this.destroyRef.onDestroy(() => {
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

  /** Enter sends, Shift+Enter breaks the line; not while an input method is composing a word. */
  protected sendOnEnter(event: KeyboardEvent, chat: HTMLFormElement) {
    if (event.isComposing) return;
    event.preventDefault();
    chat.requestSubmit();
  }

  protected async send(apiKey: string, message: HTMLTextAreaElement) {
    if (this.running()) return;
    const { signal } = (this.abort = new AbortController());
    this.running.set(true);
    const text = message.value;
    message.value = '';
    this.say('You', text);
    try {
      // Kept only when the turn ends well: a tool call without its result would break the next request.
      this.history = await this.turn(apiKey, [...this.history, { role: 'user', content: text }], signal);
    } catch (error) {
      message.value ||= text; // to send it again
      this.say('Note', signal.aborted ? 'Stopped.' : error instanceof Error ? error.message : String(error));
    } finally {
      this.running.set(false);
      this.acting.set('');
      this.show('[role=log] > :last-child');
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
    this.rendered(() => {
      const log = this.el.querySelector('[role=log]')!;
      log.scrollTop = log.scrollHeight;
    });
  }

  protected look({ from }: Entry) {
    if (from === 'You') return 'max-w-[85%] self-end rounded-lg bg-primary px-3 py-2 text-primary-foreground';
    return from === 'Step' || from === 'Note' ? 'text-muted-foreground' : 'max-w-[85%] self-start rounded-lg bg-muted px-3 py-2';
  }

  /** On a phone the chat and the form don't fit together: bring into view what matters now. */
  private show(selector: string) {
    this.rendered(() => {
      const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      this.el.querySelector(selector)?.scrollIntoView({ block: 'nearest', behavior });
    });
  }

  /** Once the change is on the page; never if the person left it while the model was working. */
  private rendered(then: () => void) {
    if (!this.destroyRef.destroyed) afterNextRender(then, { injector: this.injector });
  }

  private pause(signal: AbortSignal) {
    return new Promise<void>((resolve) => {
      setTimeout(resolve, this.pace());
      signal.addEventListener('abort', () => resolve(), { once: true });
    });
  }

  private ask(what: string, signal: AbortSignal) {
    return new Promise<boolean>((resolve) => {
      const answer = (yes: boolean) => {
        this.asking.set(null);
        resolve(yes);
      };
      this.asking.set({ what, answer });
      this.show('[data-ask]');
      signal.addEventListener('abort', () => answer(false), { once: true });
    });
  }
}

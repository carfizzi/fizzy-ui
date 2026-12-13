import { ApplicationRef, DestroyRef, Directive, ElementRef, Injectable, afterNextRender, inject } from '@angular/core';

export type FzAgentKind = 'textbox' | 'spinbutton' | 'slider' | 'checkbox' | 'switch' | 'radio' | 'combobox' | 'button';
export type FzAgentAction = 'set' | 'clear' | 'check' | 'uncheck' | 'toggle' | 'select' | 'press';

/** One control as an agent sees it. Plain JSON: send it to a model as is. */
export interface FzAgentNode {
  /** Stable while the control lives: `e1`, `e2`… */
  ref: string;
  kind: FzAgentKind;
  /** The accessible name, read like a screen reader does (aria-labelledby, aria-label, label, text). */
  label: string;
  /** aria-describedby text: hints and, while shown, errors. */
  description?: string;
  state: Record<string, string | number | boolean | { value: string; label: string }[]>;
  /** Empty while disabled or read-only. */
  actions: FzAgentAction[];
  /** Inside `data-agent-confirm`: the `allow` policy must ask a person. */
  confirm?: true;
  /** A password, card number or one-time code (or `data-agent-secret`): its value is never read. */
  secret?: true;
}

export interface FzAgentStep {
  /** A ref from `snapshot()`, or a label (exact, case-insensitive). */
  ref: string;
  action: FzAgentAction;
  /** `value` for set (text or number) and select (option value or label). */
  args?: { value?: string | number };
}

export interface FzAgentError {
  /** Index of the step that failed. */
  step: number;
  code: 'invalid' | 'not-found' | 'ambiguous' | 'unsupported' | 'denied' | 'aborted';
  message: string;
  /** For `ambiguous`: the controls that matched. */
  candidates?: { ref: string; label: string }[];
}

export interface FzAgentResult {
  ok: boolean;
  /** Steps done before stopping. There is no rollback. */
  done: number;
  /** Each done step's control, as it is after the step. */
  results: FzAgentNode[];
  error?: FzAgentError;
}

export interface FzAgentChange {
  node: FzAgentNode;
  source: 'agent' | 'user';
}

/** Decides each step; may be async (a confirm UI). `signal` aborts with the run. */
export type FzAgentAllow = (check: { step: FzAgentStep; node: FzAgentNode }, options: { signal: AbortSignal }) => boolean | Promise<boolean>;

const ACTIONS: Record<FzAgentKind, FzAgentAction[]> = {
  textbox: ['set', 'clear'],
  spinbutton: ['set', 'clear'],
  slider: ['set'],
  checkbox: ['check', 'uncheck', 'toggle'],
  switch: ['check', 'uncheck', 'toggle'],
  radio: ['check'],
  combobox: ['select'],
  button: ['press'],
};
const SECRET_AUTOCOMPLETE = /\b(current-password|new-password|one-time-code|cc-number|cc-csc)\b/;
// Out of reach for agents, as for people: hidden panels, the page behind a modal (inert / aria-hidden).
const HIDDEN = '[data-agent-hidden], [hidden], [inert], [aria-hidden=true]';
type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLButtonElement;
let nextRef = 0;

/**
 * Lets an AI agent read and use the controls of your page, through your rules:
 * `snapshot()` lists every control marked `fzAgent` (label, state, actions), `act()` runs steps on them
 * (set a field, check a box, press a button) and `subscribe()` reports changes with their source.
 * Nothing runs until you set `allow`: every step is asked there first, so the app decides what an
 * agent may do (and asks a person for steps inside `data-agent-confirm`).
 */
@Injectable({ providedIn: 'root' })
export class FzAgent {
  /** Required: decides each step. Without it every step is denied. */
  allow?: FzAgentAllow;
  private readonly appRef = inject(ApplicationRef);
  private readonly controls = new Map<FzAgentControl, string>(); // control → its last state, to report only real changes
  private readonly listeners = new Set<(change: FzAgentChange) => void>();
  private acting = false;

  /** The controls agents can reach, in page order. */
  snapshot(): { nodes: FzAgentNode[] } {
    return { nodes: this.reachable().map((c) => describe(c)!) };
  }

  /** Runs the steps in order, each asked to `allow` first. Stops at the first error. */
  async act(request: { steps: FzAgentStep[] }, options: { signal?: AbortSignal } = {}): Promise<FzAgentResult> {
    const signal = options.signal ?? new AbortController().signal;
    const results: FzAgentNode[] = [];
    const fail = (step: number, code: FzAgentError['code'], message: string, candidates?: FzAgentError['candidates']): FzAgentResult => ({
      ok: false,
      done: step,
      results,
      error: { step, code, message, ...(candidates && { candidates }) },
    });
    if (!Array.isArray(request?.steps)) return fail(0, 'invalid', 'Send { steps: [{ ref, action, args }] }.');

    for (const [i, step] of request.steps.entries()) {
      if (signal.aborted) return fail(i, 'aborted', 'Aborted.');
      if (typeof step?.ref !== 'string' || typeof step.action !== 'string') return fail(i, 'invalid', 'A step needs a ref and an action.');
      const found = this.find(step.ref);
      if (!(found instanceof FzAgentControl)) return fail(i, found.code, found.message, found.candidates);
      const node = describe(found)!;
      if (!node.actions.includes(step.action)) {
        const takes = node.actions.length ? `takes ${node.actions.join(', ')}` : `takes nothing while ${node.state['disabled'] ? 'disabled' : 'read-only'}`;
        return fail(i, 'unsupported', `"${node.label}" (${node.kind}) ${takes}.`);
      }
      if (!this.allow) return fail(i, 'denied', 'No allow policy: set FzAgent.allow first.');
      const allowed = await Promise.resolve()
        .then(() => this.allow!({ step, node }, { signal }))
        .catch(() => false);
      if (signal.aborted) return fail(i, 'aborted', 'Aborted.');
      if (!allowed) return fail(i, 'denied', `Not allowed: ${step.action} "${node.label}".`);
      const problem = this.run(found.el, step);
      if (problem) return fail(i, 'invalid', problem);
      // Let the page react (errors, controls an @if reveals) before the next step reads it.
      await this.appRef.whenStable();
      results.push(describe(found)!);
    }
    return { ok: true, done: request.steps.length, results };
  }

  /** Calls `listener` when a control's state changes, by a person or an agent. Returns an unsubscribe. */
  subscribe(listener: (change: FzAgentChange) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** @internal */
  register(control: FzAgentControl) {
    this.controls.set(control, JSON.stringify(describe(control)?.state));
  }

  /** @internal */
  unregister(control: FzAgentControl) {
    this.controls.delete(control);
  }

  /** @internal Called on the control's input and change events. */
  changed(control: FzAgentControl) {
    const node = describe(control);
    const state = JSON.stringify(node?.state);
    if (!node || !this.controls.has(control) || this.controls.get(control) === state) return;
    this.controls.set(control, state);
    const change: FzAgentChange = { node, source: this.acting ? 'agent' : 'user' };
    for (const listener of this.listeners) listener(change);
  }

  private reachable(): FzAgentControl[] {
    return [...this.controls.keys()]
      .filter((c) => c.el.isConnected && !c.el.closest(HIDDEN) && kindOf(c.el))
      .sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  }

  private find(ref: string): FzAgentControl | Pick<FzAgentError, 'code' | 'message' | 'candidates'> {
    const controls = this.reachable();
    const byRef = controls.find((c) => c.ref === ref);
    if (byRef) return byRef;
    const want = squash(ref).toLowerCase();
    const matches = controls.filter((c) => labelOf(c.el).toLowerCase() === want);
    if (matches.length === 1) return matches[0];
    if (!matches.length) return { code: 'not-found', message: `No control "${ref}". Take a snapshot for refs and labels.` };
    return {
      code: 'ambiguous',
      message: `${matches.length} controls are called "${ref}": use a ref.`,
      candidates: matches.map((c) => ({ ref: c.ref, label: labelOf(c.el) })),
    };
  }

  /** Does what a person would, through the DOM, so forms and listeners react as usual. */
  private run(el: Control, step: FzAgentStep): string | void {
    this.acting = true;
    try {
      const value = step.args?.value;
      switch (step.action) {
        case 'set':
        case 'clear': {
          const next = step.action === 'clear' ? '' : value;
          if (typeof next !== 'string' && typeof next !== 'number') return 'set needs args.value (text or number).';
          if ((el.type === 'number' || el.type === 'range') && (next === '' ? step.action === 'set' : !Number.isFinite(Number(next))))
            return `"${next}" is not a number.`;
          el.value = String(next);
          fire(el, 'input');
          fire(el, 'change');
          break;
        }
        case 'select': {
          const select = el as HTMLSelectElement;
          const want = String(value ?? '').trim().toLowerCase();
          const option = [...select.options].find((o) => !o.disabled && (o.value.toLowerCase() === want || squash(o.text).toLowerCase() === want));
          if (!option) return `No option "${value ?? ''}". Options: ${[...select.options].map((o) => squash(o.text)).join(', ')}.`;
          select.value = option.value;
          fire(el, 'input');
          fire(el, 'change');
          break;
        }
        // A click, as a person: the browser toggles, then fires input and change.
        case 'check':
        case 'uncheck':
          if ((el as HTMLInputElement).checked !== (step.action === 'check')) el.click();
          break;
        case 'toggle':
        case 'press':
          el.click();
          break;
      }
      // Leaving the control marks it touched, so its errors show (and the agent reads them in `description`).
      if (step.action !== 'press') {
        el.dispatchEvent(new FocusEvent('blur'));
        el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
      }
    } finally {
      this.acting = false;
    }
  }
}

/**
 * Puts a native control within an agent's reach: `<input fzInput fzAgent>`. Works on inputs (text,
 * email, number, range, checkbox, switch, radio…), textareas, single selects and buttons.
 * Mark containers with `data-agent-hidden` (out of reach), `data-agent-confirm` (a person must
 * approve) or `data-agent-secret` (value never read).
 */
@Directive({
  selector: '[fzAgent]',
  host: { '(input)': 'agent.changed(this)', '(change)': 'agent.changed(this)' },
})
export class FzAgentControl {
  readonly ref = `e${++nextRef}`;
  readonly el: Control = inject(ElementRef).nativeElement;
  protected readonly agent = inject(FzAgent);

  constructor() {
    // Browser only (the page may be prerendered), and after fzField has wired the labels.
    afterNextRender(() => this.agent.register(this));
    inject(DestroyRef).onDestroy(() => this.agent.unregister(this));
  }
}

function describe(control: FzAgentControl): FzAgentNode | null {
  const el = control.el;
  const kind = kindOf(el);
  if (!kind) return null;
  const secret =
    !!el.closest('[data-agent-secret]') || (el instanceof HTMLInputElement && (el.type === 'password' || SECRET_AUTOCOMPLETE.test(el.autocomplete)));
  const state: FzAgentNode['state'] = {};
  const input = el as HTMLInputElement;
  switch (kind) {
    case 'textbox':
    case 'spinbutton':
    case 'slider':
      if (secret) state['filled'] = !!el.value;
      else state['value'] = kind === 'slider' && el.value !== '' ? Number(el.value) : el.value;
      for (const key of ['min', 'max', 'step'] as const) if (kind !== 'textbox' && input[key]) state[key] = Number(input[key]);
      break;
    case 'checkbox':
    case 'switch':
      state['checked'] = input.checked;
      if (input.indeterminate) state['indeterminate'] = true;
      break;
    case 'radio':
      state['checked'] = input.checked;
      if (input.name) state['group'] = input.name;
      break;
    case 'combobox':
      state['value'] = el.value;
      state['options'] = [...(el as HTMLSelectElement).options].map((o) => ({ value: o.value, label: squash(o.text) }));
      break;
    case 'button':
      for (const key of ['pressed', 'expanded'] as const) {
        const value = el.getAttribute(`aria-${key}`);
        if (value === 'true' || value === 'false') state[key] = value === 'true';
      }
      break;
  }
  const disabled = el.disabled || el.getAttribute('aria-disabled') === 'true';
  const readonly = 'readOnly' in el && el.readOnly && kind !== 'checkbox' && kind !== 'switch' && kind !== 'radio';
  if (disabled) state['disabled'] = true;
  if (readonly) state['readonly'] = true;
  if ('required' in el && el.required) state['required'] = true;
  if (el.getAttribute('aria-invalid') === 'true') state['invalid'] = true;

  const description = textOf(el, 'aria-describedby');
  return {
    ref: control.ref,
    kind,
    label: labelOf(el),
    ...(description && { description }),
    state,
    actions: disabled || readonly ? [] : ACTIONS[kind],
    ...(el.closest('[data-agent-confirm]') && { confirm: true as const }),
    ...(secret && { secret: true as const }),
  };
}

function kindOf(el: HTMLElement): FzAgentKind | null {
  if (el instanceof HTMLTextAreaElement) return 'textbox';
  if (el instanceof HTMLSelectElement) return el.multiple ? null : 'combobox';
  if (el instanceof HTMLButtonElement) return 'button';
  if (!(el instanceof HTMLInputElement)) return null;
  switch (el.type) {
    case 'checkbox':
      return el.getAttribute('role') === 'switch' ? 'switch' : 'checkbox';
    case 'radio':
      return 'radio';
    case 'range':
      return 'slider';
    case 'number':
      return 'spinbutton';
    case 'button':
    case 'submit':
    case 'reset':
      return 'button';
    case 'hidden':
    case 'file':
    case 'image':
    case 'color':
      return null;
    default:
      return 'textbox';
  }
}

/** The accessible name, in the order a browser computes it (simplified). */
function labelOf(el: Control): string {
  const name =
    textOf(el, 'aria-labelledby') ||
    squash(el.getAttribute('aria-label') ?? '') ||
    [...('labels' in el && el.labels ? el.labels : [])].map((l) => squash(l.textContent ?? '')).join(' ') ||
    (el instanceof HTMLButtonElement ? squash(el.textContent ?? '') : '') ||
    (el instanceof HTMLInputElement && ['button', 'submit', 'reset'].includes(el.type) ? el.value : '') ||
    squash(el.title || el.getAttribute('placeholder') || '');
  return name.trim();
}

function textOf(el: HTMLElement, attribute: string): string {
  const ids = el.getAttribute(attribute)?.split(/\s+/).filter(Boolean) ?? [];
  return squash(ids.map((id) => el.ownerDocument.getElementById(id)?.textContent ?? '').join(' '));
}

function squash(text: string) {
  return text.replace(/\s+/g, ' ').trim();
}

function fire(el: HTMLElement, type: string) {
  el.dispatchEvent(new Event(type, { bubbles: true }));
}

export const FZ_AGENT = [FzAgentControl] as const;

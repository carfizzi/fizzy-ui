import { ApplicationRef, DestroyRef, Directive, ElementRef, Injectable, afterNextRender, inject } from '@angular/core';

export type FzAgentKind = 'textbox' | 'spinbutton' | 'slider' | 'checkbox' | 'switch' | 'radio' | 'combobox' | 'tablist' | 'menubar' | 'button';
export type FzAgentAction = 'set' | 'clear' | 'check' | 'uncheck' | 'toggle' | 'select' | 'deselect' | 'choose' | 'press';

/** One control as an agent sees it. Plain JSON: send it to a model as is. */
export interface FzAgentNode {
  /** Stable while the control lives: `e1`, `e2`… */
  ref: string;
  kind: FzAgentKind;
  /** The accessible name, read like a screen reader does (aria-labelledby, aria-label, label, text). */
  label: string;
  /** aria-describedby text: hints and, while shown, errors. */
  description?: string;
  /** What it shows: `value`, `checked`, `options` (labels)… */
  state: Record<string, string | number | boolean | string[]>;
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
  /**
   * `value`: the text or number for set; the option or tab label for select and deselect;
   * the menu item label for choose, or a path through submenus (`["Share", "Email"]`).
   */
  args?: { value?: string | number | string[] };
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

const SECRET_AUTOCOMPLETE = /\b(current-password|new-password|one-time-code|cc-number|cc-csc)\b/;
// Out of reach for agents, as for people: hidden panels, the page behind a modal (inert / aria-hidden).
const HIDDEN = '[data-agent-hidden], [hidden], [inert], [aria-hidden=true]';
type Control = HTMLElement & Partial<Pick<HTMLInputElement, 'value' | 'disabled' | 'type'>>;
let nextRef = 0;

/**
 * Lets an AI agent read and use the controls of your page, through your rules:
 * `snapshot()` lists every control marked `fzAgent` (label, state, actions), `act()` runs steps on them
 * (set a field, check a box, pick an option, choose a menu item) and `subscribe()` reports changes
 * with their source. Nothing runs until you set `allow`: every step is asked there first, so the app
 * decides what an agent may do (and asks a person for steps inside `data-agent-confirm`).
 */
@Injectable({ providedIn: 'root' })
export class FzAgent {
  /** Required: decides each step. Without it every step is denied. */
  allow?: FzAgentAllow;
  private readonly appRef = inject(ApplicationRef);
  // control → its last state (to report only real changes) and the observer of its ARIA state
  private readonly controls = new Map<FzAgentControl, { state: string; observer: MutationObserver }>();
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

      // shortcut: a person's change while a step waits for the page is reported as the agent's; track the event target if that matters.
      this.acting = true;
      try {
        const problem = await this.run(found.el, node, step);
        // Let the page react (errors, controls an @if reveals) before the next step reads it.
        await this.settle();
        this.changed(found);
        if (problem) return fail(i, 'invalid', problem);
      } finally {
        this.acting = false;
      }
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
    // Aria components change no value a DOM event reports: watch what they show instead.
    const entry = { state: stateKey(describe(control)), observer: new MutationObserver(() => this.changed(control)) };
    this.controls.set(control, entry);
    // Bindings may still settle (a form writes its value after the first render): start from the stable page.
    void this.settle().then(() => {
      if (this.controls.get(control) !== entry) return;
      entry.state = stateKey(describe(control));
      entry.observer.observe(control.el, {
        subtree: true,
        childList: true,
        characterData: true,
        attributeFilter: ['aria-selected', 'aria-checked', 'aria-pressed'],
      });
    });
  }

  /** @internal */
  unregister(control: FzAgentControl) {
    this.controls.get(control)?.observer.disconnect();
    this.controls.delete(control);
  }

  /** @internal Called on the control's input and change events, and when its ARIA state changes. */
  changed(control: FzAgentControl) {
    const entry = this.controls.get(control);
    const node = describe(control);
    const state = stateKey(node);
    if (!node || !entry || entry.state === state) return;
    entry.state = state;
    const change: FzAgentChange = { node, source: this.acting ? 'agent' : 'user' };
    for (const listener of this.listeners) listener(change);
  }

  private settle() {
    return this.appRef.whenStable();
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

  /** Does what a person would, through the DOM, so forms, Aria and listeners react as usual. */
  private async run(el: Control, node: FzAgentNode, step: FzAgentStep): Promise<string | void> {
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
      case 'select':
      case 'deselect': {
        if (typeof value !== 'string' && typeof value !== 'number') return `${step.action} needs args.value (a label).`;
        const problem = el instanceof HTMLSelectElement ? selectNative(el, String(value)) : node.kind === 'tablist' ? selectTab(el, String(value)) : await this.pick(el, String(value), step.action === 'select');
        if (problem) return problem;
        break;
      }
      case 'choose': {
        const path = Array.isArray(value) ? value.map(String) : typeof value === 'string' ? [value] : [];
        if (!path.length) return 'choose needs args.value: an item label, or a path of labels through submenus.';
        return this.choose(el, node.kind, path);
      }
      // A click, as a person: a native checkbox toggles, then fires input and change.
      case 'check':
      case 'uncheck':
        if ((el as HTMLInputElement).checked !== (step.action === 'check')) press(el);
        break;
      case 'toggle':
      case 'press':
        press(el);
        return;
    }
    // Leaving the control marks it touched, so its errors show (and the agent reads them in `description`).
    el.dispatchEvent(new FocusEvent('blur'));
    el.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    // Aria closes a combobox's popup in a setTimeout after focusout: let it run before the next step opens one.
    await new Promise((resolve) => setTimeout(resolve));
  }

  /** Opens a popup list (select, multiselect, combobox input) and clicks the option, as a person would. */
  private async pick(el: Control, label: string, select: boolean): Promise<string | void> {
    if (el instanceof HTMLInputElement) {
      // Type it first: the list filters down to it.
      el.value = label;
      fire(el, 'input');
      await this.settle();
    }
    const list = await this.open(el);
    if (!list) return el instanceof HTMLInputElement ? `No option "${label}".` : 'The list did not open.';
    const close = () => {
      if (el.getAttribute('aria-expanded') === 'true') escape(el);
    };
    const options = [...list.querySelectorAll<HTMLElement>('[role=option]')];
    const option = byText(options, label);
    if (!select && list.getAttribute('aria-multiselectable') !== 'true') {
      close();
      return 'deselect is only for lists with many choices.';
    }
    if (!option || isDisabled(option)) {
      close();
      return option ? `"${label}" is disabled.` : `No option "${label}". Options: ${options.map(nameText).join(', ') || 'none'}.`;
    }
    // An input always takes the click (its text becomes the option's); a list only when it changes something.
    if (el instanceof HTMLInputElement || (option.getAttribute('aria-selected') === 'true') !== select) press(option);
    await this.settle();
    close(); // a multiselect stays open after a pick
  }

  /** Opens the menu (or uses the menubar's own items) and clicks through the path of labels. */
  private async choose(el: Control, kind: FzAgentKind, path: string[]): Promise<string | void> {
    let menu: HTMLElement | null = kind === 'menubar' ? el : await this.open(el);
    let opened: HTMLElement | null = kind === 'menubar' ? null : menu;
    for (const [i, label] of path.entries()) {
      const items = menu ? menuItems(menu) : [];
      const item = byText(items, label);
      if (!item || isDisabled(item)) {
        if (opened) escape(opened);
        return item ? `"${label}" is disabled.` : `No item "${label}". Items: ${items.map(nameText).join(', ') || 'none'}.`;
      }
      press(item);
      await this.settle();
      if (i === path.length - 1) break;
      menu = popupOf(item);
      opened ??= menu;
      if (!menu) {
        if (opened) escape(opened);
        return `"${label}" has no submenu.`;
      }
    }
  }

  private async open(el: HTMLElement): Promise<HTMLElement | null> {
    if (el.getAttribute('aria-expanded') !== 'true') {
      press(el);
      await this.settle();
    }
    return popupOf(el);
  }
}

/**
 * Puts a control within an agent's reach: `<input fzInput fzAgent>`, `<fz-select fzAgent>`,
 * `<ul fzTabList fzAgent>`, `<button [fzMenuTrigger]="m.menu" fzAgent>`, `<div fzMenubar fzAgent>`.
 * Works on native inputs (text, email, number, range, checkbox, switch, radio…), textareas, single
 * selects and buttons, and on the element that carries the role: combobox (select, multiselect,
 * combobox input), tablist, menubar, or a button that opens a menu.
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
  let actions: FzAgentAction[] = [];
  switch (kind) {
    case 'textbox':
    case 'spinbutton':
    case 'slider':
      if (secret) state['filled'] = !!input.value;
      else state['value'] = kind === 'slider' && input.value !== '' ? Number(input.value) : input.value;
      for (const key of ['min', 'max', 'step'] as const) if (kind !== 'textbox' && input[key]) state[key] = Number(input[key]);
      actions = kind === 'slider' ? ['set'] : ['set', 'clear'];
      break;
    case 'checkbox':
    case 'switch':
      state['checked'] = input.checked;
      if (input.indeterminate) state['indeterminate'] = true;
      actions = ['check', 'uncheck', 'toggle'];
      break;
    case 'radio':
      state['checked'] = input.checked;
      if (input.name) state['group'] = input.name;
      actions = ['check'];
      break;
    case 'combobox': {
      if (el instanceof HTMLSelectElement) {
        state['value'] = el.selectedOptions[0] ? squash(el.selectedOptions[0].text) : '';
        state['options'] = [...el.options].map((o) => squash(o.text));
        actions = ['select'];
        break;
      }
      // A select shows its value as text (or a placeholder, marked data-placeholder); an input in its value.
      state['value'] = el instanceof HTMLInputElement ? el.value : el.querySelector('[data-placeholder]') ? '' : nameText(el);
      // shortcut: a popup's options exist only while it is open, so a closed select lists none; read the items' data if agents need them up front.
      const list = popupOf(el);
      if (list) state['options'] = [...list.querySelectorAll<HTMLElement>('[role=option]')].map(nameText);
      actions = el instanceof HTMLInputElement ? ['set', 'clear', 'select'] : ['select', 'deselect'];
      break;
    }
    case 'tablist': {
      const tabs = ownTabs(el);
      const selected = tabs.find((t) => t.getAttribute('aria-selected') === 'true');
      state['value'] = selected ? nameText(selected) : '';
      state['options'] = tabs.map(nameText);
      actions = ['select'];
      break;
    }
    case 'menubar':
      state['options'] = menuItems(el).map(nameText);
      actions = ['choose'];
      break;
    case 'button':
      for (const key of ['pressed', 'expanded'] as const) {
        const value = el.getAttribute(`aria-${key}`);
        if (value === 'true' || value === 'false') state[key] = value === 'true';
      }
      actions = ['true', 'menu'].includes(el.getAttribute('aria-haspopup') ?? '') ? ['press', 'choose'] : ['press'];
      break;
  }
  const disabled = isDisabled(el);
  const readonly = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.readOnly && !['checkbox', 'radio'].includes(el.type) : false;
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
    actions: disabled || readonly ? [] : actions,
    ...(el.closest('[data-agent-confirm]') && { confirm: true as const }),
    ...(secret && { secret: true as const }),
  };
}

/** What counts as a change: not the options a popup offers while it is open. */
function stateKey(node: FzAgentNode | null) {
  return JSON.stringify(node && { ...node.state, options: undefined });
}

function kindOf(el: HTMLElement): FzAgentKind | null {
  const role = el.getAttribute('role');
  if (el instanceof HTMLTextAreaElement) return 'textbox';
  if (el instanceof HTMLSelectElement) return el.multiple ? null : 'combobox';
  if (el instanceof HTMLButtonElement) return 'button';
  if (el instanceof HTMLInputElement) {
    if (role === 'combobox') return 'combobox';
    switch (el.type) {
      case 'checkbox':
        return role === 'switch' ? 'switch' : 'checkbox';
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
  return role === 'combobox' || role === 'tablist' || role === 'menubar' || role === 'button' ? role : null;
}

/** The accessible name, in the order a browser computes it (simplified). */
function labelOf(el: Control): string {
  const name =
    textOf(el, 'aria-labelledby') ||
    squash(el.getAttribute('aria-label') ?? '') ||
    [...('labels' in el && el.labels instanceof NodeList ? el.labels : [])].map((l) => squash(l.textContent ?? '')).join(' ') ||
    (el instanceof HTMLButtonElement || el.getAttribute('role') === 'button' ? nameText(el) : '') ||
    (el instanceof HTMLInputElement && ['button', 'submit', 'reset'].includes(el.type) ? el.value : '') ||
    squash(el.title || el.getAttribute('placeholder') || '');
  return name.trim();
}

function textOf(el: HTMLElement, attribute: string): string {
  const ids = el.getAttribute(attribute)?.split(/\s+/).filter(Boolean) ?? [];
  return squash(ids.map((id) => el.ownerDocument.getElementById(id)?.textContent ?? '').join(' '));
}

/** The text a person reads in an element: what is aria-hidden inside it (icons, shortcuts) is skipped. */
function nameText(el: HTMLElement): string {
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let text = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const hidden = node.parentElement?.closest('[aria-hidden=true]');
    if (!hidden || !el.contains(hidden)) text += node.textContent;
  }
  return squash(text);
}

function byText(elements: HTMLElement[], label: string) {
  const want = squash(label).toLowerCase();
  return elements.find((e) => nameText(e).toLowerCase() === want || squash(e.getAttribute('aria-label') ?? '').toLowerCase() === want);
}

function isDisabled(el: Control) {
  return !!el.disabled || el.getAttribute('aria-disabled') === 'true';
}

/** The open popup (listbox, menu) an element controls. */
function popupOf(el: HTMLElement): HTMLElement | null {
  const id = el.getAttribute('aria-controls');
  return el.getAttribute('aria-expanded') === 'true' && id ? el.ownerDocument.getElementById(id) : null;
}

/** A menu's own items: a submenu sits inside its parent menu in the DOM. */
function menuItems(menu: HTMLElement): HTMLElement[] {
  return [...menu.querySelectorAll<HTMLElement>('[role^=menuitem]')].filter((i) => i.parentElement?.closest('[role=menu], [role=menubar]') === menu);
}

function ownTabs(list: HTMLElement): HTMLElement[] {
  return [...list.querySelectorAll<HTMLElement>('[role=tab]')].filter((t) => t.closest('[role=tablist]') === list);
}

function selectNative(select: HTMLSelectElement, label: string): string | void {
  const want = label.trim().toLowerCase();
  const option = [...select.options].find((o) => !o.disabled && (o.value.toLowerCase() === want || squash(o.text).toLowerCase() === want));
  if (!option) return `No option "${label}". Options: ${[...select.options].map((o) => squash(o.text)).join(', ')}.`;
  select.value = option.value;
  fire(select, 'input');
  fire(select, 'change');
}

function selectTab(list: HTMLElement, label: string): string | void {
  const tabs = ownTabs(list);
  const tab = byText(tabs, label);
  if (!tab) return `No tab "${label}". Tabs: ${tabs.map(nameText).join(', ')}.`;
  if (isDisabled(tab)) return `"${label}" is disabled.`;
  press(tab);
}

function squash(text: string) {
  return text.replace(/\s+/g, ' ').trim();
}

function fire(el: HTMLElement, type: string) {
  el.dispatchEvent(new Event(type, { bubbles: true }));
}

/** A mouse click's whole event sequence, as the CDK test harnesses send it: Aria acts on pointer events. */
function press(el: HTMLElement) {
  const init = { bubbles: true, cancelable: true, composed: true, button: 0, buttons: 1, detail: 1 };
  const Pointer = typeof PointerEvent === 'undefined' ? MouseEvent : PointerEvent;
  el.dispatchEvent(new Pointer('pointerdown', init));
  el.dispatchEvent(new MouseEvent('mousedown', init));
  el.dispatchEvent(new Pointer('pointerup', init));
  el.dispatchEvent(new MouseEvent('mouseup', init));
  el.click(); // a native control's activation (toggle, submit) comes with it
}

function escape(el: HTMLElement) {
  el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
}

export const FZ_AGENT = [FzAgentControl] as const;

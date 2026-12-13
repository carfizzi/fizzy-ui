import { ApplicationRef, DestroyRef, Directive, ElementRef, Injectable, afterNextRender, inject } from '@angular/core';

export type FzAgentKind =
  | 'textbox' | 'spinbutton' | 'slider' | 'checkbox' | 'switch' | 'radio' | 'combobox' | 'listbox' | 'tags'
  | 'tablist' | 'tree' | 'grid' | 'date' | 'menubar' | 'contextmenu' | 'button';
export type FzAgentAction =
  | 'set' | 'clear' | 'check' | 'uncheck' | 'toggle' | 'select' | 'deselect' | 'expand' | 'collapse' | 'add' | 'remove' | 'choose' | 'press';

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
   * `value`: the text or number for set (a date as `YYYY-MM-DD`); the option, tab or tag label for
   * select, deselect, add and remove; a grid row by the text of one of its cells; a tree item by
   * label or path (`["src", "app"]`, or a path as the snapshot lists it); a menu item label for
   * choose, or a path through submenus (`["Share", "Email"]`).
   * In a grid, `row` and `column` make the step act on the control inside a cell, with the actions
   * that control takes: `row` is the text of one of the row's cells (none: the header row), `column`
   * a column's title or the control's own label (`{ row: 'Ada', column: 'City', value: 'Rome' }`).
   */
  args?: { value?: string | number | string[]; row?: string | number; column?: string | number };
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
const POPUP = '[role=menu], [role=listbox], [role=dialog]';
const CONTROLS = 'input, textarea, select, button, [role], [data-chip-input]';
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
      const at = locate(found, step);
      if (typeof at === 'string') return fail(i, 'invalid', at);
      const { node } = at;
      if (!node.actions.includes(step.action)) {
        const takes = node.actions.length ? `takes ${node.actions.join(', ')}` : `takes nothing while ${node.state['disabled'] ? 'disabled' : 'read-only'}`;
        const hint = node.kind === 'grid' ? ' Give args.row and args.column to act on a cell.' : '';
        return fail(i, 'unsupported', `"${node.label}" (${node.kind}) ${takes}.${hint}`);
      }
      if (!this.allow) return fail(i, 'denied', 'No allow policy: set FzAgent.allow first.');
      const allowed = await Promise.resolve()
        .then(() => this.allow!({ step, node }, { signal }))
        .catch(() => false);
      if (signal.aborted) return fail(i, 'aborted', 'Aborted.');
      if (!allowed) return fail(i, 'denied', `Not allowed: ${step.action} "${node.label}".`);

      // The page may have changed while a person was deciding: act on the row they approved, wherever it is now.
      const now = locate(found, step);
      if (typeof now === 'string') return fail(i, 'invalid', now);
      if (now.node.confirm && !node.confirm) return fail(i, 'denied', `"${node.label}" needs a person's approval now: try again.`);

      // shortcut: a person's change while a step waits for the page is reported as the agent's; track the event target if that matters.
      this.acting = true;
      try {
        const problem = await this.run(now.el, now.node, step);
        // Let the page react (errors, controls an @if reveals) before the next step reads it.
        await this.settle();
        this.changed(found);
        if (problem) return fail(i, 'invalid', problem);
      } finally {
        this.acting = false;
      }
      results.push(describe(now.el.isConnected ? { ref: found.ref, target: now.el } : found)!);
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
        attributeFilter: ['aria-selected', 'aria-checked', 'aria-pressed', 'aria-sort', 'data-date-picker'],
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
      .filter((c) => c.el.isConnected && !c.el.closest(HIDDEN) && kindOf(c.target))
      .sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  }

  private find(ref: string): FzAgentControl | Pick<FzAgentError, 'code' | 'message' | 'candidates'> {
    const controls = this.reachable();
    const byRef = controls.find((c) => c.ref === ref);
    if (byRef) return byRef;
    const want = squash(ref).toLowerCase();
    const matches = controls.filter((c) => describe(c)!.label.toLowerCase() === want);
    if (matches.length === 1) return matches[0];
    if (!matches.length) return { code: 'not-found', message: `No control "${ref}". Take a snapshot for refs and labels.` };
    return {
      code: 'ambiguous',
      message: `${matches.length} controls are called "${ref}": use a ref.`,
      candidates: matches.map((c) => ({ ref: c.ref, label: describe(c)!.label })),
    };
  }

  /** Does what a person would, through the DOM, so forms, Aria and listeners react as usual. */
  private async run(el: Control, node: FzAgentNode, step: FzAgentStep): Promise<string | void> {
    const value = step.args?.value;
    switch (step.action) {
      case 'set':
      case 'clear': {
        if (node.kind === 'date') {
          const problem = await this.setDate(el, value);
          if (problem) return problem;
          break;
        }
        const next = step.action === 'clear' ? '' : value;
        if (typeof next !== 'string' && typeof next !== 'number') return 'set needs args.value (text or number).';
        if ((el.type === 'number' || el.type === 'range') && (next === '' ? step.action === 'set' : !Number.isFinite(Number(next))))
          return `"${next}" is not a number.`;
        if (el.closest('[role=grid]')) {
          // An editable cell starts editing on the first key typed, once Aria knows it has focus.
          el.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
          key(el, /^[a-z0-9]/i.exec(String(next))?.[0] ?? '0');
          await this.settle();
        }
        el.value = String(next);
        fire(el, 'input');
        fire(el, 'change');
        break;
      }
      case 'select':
      case 'deselect':
      case 'expand':
      case 'collapse':
      case 'add':
      case 'remove': {
        const on = step.action === 'select' || step.action === 'expand' || step.action === 'add';
        if (node.kind === 'tree') {
          const item = await this.treeItem(el, value, node);
          if (typeof item === 'string') return item;
          const problem = step.action.endsWith('select') ? await this.selectItem(el, item, on, node) : await this.expand(el, item, on, node);
          if (problem) return problem;
          break;
        }
        if (typeof value !== 'string' && typeof value !== 'number') return `${step.action} needs args.value (a label).`;
        const label = String(value);
        const problem =
          el instanceof HTMLSelectElement ? selectNative(el, label)
          : node.kind === 'tablist' ? selectTab(el, label)
          : node.kind === 'listbox' ? await this.selectOption(el, label, on, node)
          : node.kind === 'grid' ? await this.selectRow(el, label, on)
          : node.kind === 'tags' ? await (on ? this.addTag(el, label) : this.removeTag(el, label))
          : await this.pick(el, label, on, node);
        if (problem) return problem;
        break;
      }
      case 'choose': {
        const path = Array.isArray(value) ? value.map(String) : typeof value === 'string' ? [value] : [];
        if (!path.length) return 'choose needs args.value: an item label, or a path of labels through submenus.';
        return this.choose(el, node, path);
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
  private async pick(el: Control, label: string, select: boolean, node: FzAgentNode): Promise<string | void> {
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
    const options = optionsOf(list);
    const option = byText(options, label);
    if (!select && list.getAttribute('aria-multiselectable') !== 'true') {
      close();
      return 'deselect is only for lists with many choices.';
    }
    if (!option || isDisabled(option) || refused(option, node)) {
      close();
      return option ? refused(option, node) || `"${label}" is disabled.` : `No option "${label}". Options: ${options.map(nameText).join(', ') || 'none'}.`;
    }
    // An input always takes the click (its text becomes the option's); a list only when it changes something.
    if (el instanceof HTMLInputElement || (option.getAttribute('aria-selected') === 'true') !== select) press(option);
    await this.settle();
    close(); // a multiselect stays open after a pick
  }

  /** Opens the menu (or uses the menubar's own items) and clicks through the path of labels. */
  private async choose(el: Control, node: FzAgentNode, path: string[]): Promise<string | void> {
    const { kind } = node;
    let menu: HTMLElement | null = kind === 'menubar' ? el : kind === 'contextmenu' ? await this.openContextMenu(el) : await this.open(el);
    let opened: HTMLElement | null = kind === 'menubar' ? null : menu;
    for (const [i, label] of path.entries()) {
      const items = menu ? menuItems(menu) : [];
      const item = byText(items, label);
      if (!item || isDisabled(item) || refused(item, node)) {
        if (opened) escape(opened);
        return item ? refused(item, node) || `"${label}" is disabled.` : `No item "${label}". Items: ${items.map(nameText).join(', ') || 'none'}.`;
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

  /** An inline listbox (chips too): clicks the option when that changes it. */
  private async selectOption(list: HTMLElement, label: string, select: boolean, node: FzAgentNode): Promise<string | void> {
    const options = optionsOf(list);
    const option = byText(options, label);
    if (!option) return `No option "${label}". Options: ${options.map(nameText).join(', ')}.`;
    if (isDisabled(option)) return `"${label}" is disabled.`;
    return this.selectItem(list, option, select, node);
  }

  /**
   * Selects or deselects an option or tree item, as a person would. In a list with many choices a
   * plain click replaces the selection when it follows focus, so a Ctrl+click goes first (it toggles
   * there); where it changes nothing, the list toggles on a plain click.
   */
  private async selectItem(list: HTMLElement, item: HTMLElement, select: boolean, node: FzAgentNode): Promise<string | void> {
    const multi = list.getAttribute('aria-multiselectable') === 'true';
    if (!select && !multi) return `deselect is only for a ${node.kind === 'tree' ? 'tree' : 'list'} with many choices.`;
    if (isDisabled(item)) return `"${nameText(item)}" is disabled.`;
    if (refused(item, node)) return refused(item, node);
    const selected = () => item.getAttribute('aria-selected') === 'true';
    for (const ctrlKey of multi ? [true, false] : [false]) {
      if (selected() === select) return;
      press(item, { ctrlKey });
      await this.settle();
    }
    if (selected() !== select) return `"${nameText(item)}" did not change.`;
  }

  /** A tree item by path (expanding each parent on the way) or by label among the items shown. */
  private async treeItem(tree: HTMLElement, value: unknown, node: FzAgentNode): Promise<HTMLElement | string> {
    if (typeof value === 'string' || typeof value === 'number') {
      const want = squash(String(value)).toLowerCase();
      const items = treeItems(tree);
      const byPath = items.filter((i) => pathOf(tree, i).toLowerCase() === want);
      const byLabel = byPath.length ? byPath : items.filter((i) => nameText(i).toLowerCase() === want);
      if (byLabel.length === 1) return byLabel[0];
      return byLabel.length
        ? `"${value}" is in ${byLabel.length} places: ${byLabel.map((i) => pathOf(tree, i)).join(', ')}. Use the path.`
        : `No item "${value}". Shown: ${items.map((i) => pathOf(tree, i)).join(', ')}. Expand a parent to see its children, or give the path.`;
    }
    if (!Array.isArray(value) || !value.length) return 'Give args.value: an item label, or its path from the top (["src", "app"]).';
    let parent: HTMLElement | null = null;
    for (const [i, label] of value.map(String).entries()) {
      const level: HTMLElement[] = treeItems(tree).filter((item) => item.parentElement?.closest('[role=treeitem], [role=tree]') === (parent ?? tree));
      const item = byText(level, label);
      if (!item) return `No item "${label}"${parent ? ` in "${pathOf(tree, parent)}"` : ''}. Items: ${level.map(nameText).join(', ')}.`;
      if (i < value.length - 1) {
        const problem = await this.expand(tree, item, true, node);
        if (problem) return problem;
      }
      parent = item;
    }
    return parent!;
  }

  /** Expands or collapses a tree item with the arrow keys, as a click would also select it. */
  private async expand(tree: HTMLElement, item: HTMLElement, open: boolean, node: FzAgentNode): Promise<string | void> {
    if (!item.hasAttribute('aria-expanded')) return `"${nameText(item)}" has no children.`;
    if ((item.getAttribute('aria-expanded') === 'true') === open) return;
    if (refused(item, node)) return refused(item, node);
    item.focus();
    // Aria makes the focused item the active one on focusin, which a window in the background never gets.
    item.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    const rtl = getComputedStyle(tree).direction === 'rtl';
    key(item, open !== rtl ? 'ArrowRight' : 'ArrowLeft');
    await this.settle();
    if ((item.getAttribute('aria-expanded') === 'true') !== open) return `"${nameText(item)}" did not ${open ? 'expand' : 'collapse'}.`;
  }

  /** A grid row, found by the text of one of its cells: its checkbox, or the row itself, is clicked. */
  private async selectRow(grid: HTMLElement, text: string, select: boolean): Promise<string | void> {
    const row = findRow(grid, text);
    if (typeof row === 'string') return row;
    if (rowSelected(row) === select) return;
    const box = rowBox(row);
    if (box?.disabled) return `The row "${rowText(row)}" cannot be selected.`;
    press(box ?? rowCells(row)[0] ?? row);
    await this.settle();
    if (rowSelected(row) !== select) return 'This grid has no row selection.';
  }

  /** A date picker or calendar: moves month by month (PageDown/PageUp, Shift for years), then clicks the day. */
  private async setDate(el: HTMLElement, value: unknown): Promise<string | void> {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'set needs args.value as a date: YYYY-MM-DD.';
    const grid = el.getAttribute('role') === 'grid' ? el : (await this.open(el))?.querySelector<HTMLElement>('[role=grid]');
    if (!grid) return 'The calendar did not open.';
    const close = () => {
      const popup = popupOf(el);
      if (popup) escape(popup);
    };
    const month = () => grid.querySelector('[data-date]')?.getAttribute('data-date')?.slice(0, 7) ?? '';
    for (let shown = month(); shown && shown !== value.slice(0, 7); ) {
      const months = (+value.slice(0, 4) - +shown.slice(0, 4)) * 12 + (+value.slice(5, 7) - +shown.slice(5, 7));
      key(grid, months > 0 ? 'PageDown' : 'PageUp', Math.abs(months) >= 12);
      await this.settle();
      if (month() === shown) break; // min or max stopped it
      shown = month();
    }
    const day = grid.querySelector<HTMLElement>(`[data-date="${value}"]`);
    if (!day || isDisabled(day)) {
      close();
      return day ? `${value} cannot be picked.` : `${value} is outside the dates it allows.`;
    }
    press(day);
    await this.settle();
  }

  /** A tag input: types the tag and presses Enter. */
  private async addTag(el: HTMLElement, tag: string): Promise<string | void> {
    const input = el.querySelector('input');
    if (!input) return 'No text field to type in.';
    input.value = tag;
    fire(input, 'input');
    key(input, 'Enter');
    await this.settle();
    if (!byText(tags(el), tag)) return `"${tag}" was not added.`;
  }

  /** A tag input: clicks the tag's remove button. */
  private async removeTag(el: HTMLElement, tag: string): Promise<string | void> {
    const item = byText(tags(el), tag);
    const button = item?.querySelector('button');
    if (!button) return `No tag "${tag}". Tags: ${tags(el).map(nameText).join(', ') || 'none'}.`;
    press(button);
    await this.settle();
  }

  /** Right-clicks the area at its center, as a person would; its hidden anchor then controls the menu. */
  private async openContextMenu(area: HTMLElement): Promise<HTMLElement | null> {
    const anchor = area.querySelector<HTMLElement>('[ngMenuTrigger]');
    if (!anchor) return null;
    if (!popupOf(anchor)) {
      const box = area.getBoundingClientRect();
      press(area, { button: 2, buttons: 2, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 }, 'contextmenu');
      await this.settle();
    }
    return popupOf(anchor);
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
 * `<ul fzTabList fzAgent>`, `<fz-tree fzAgent>`, `<table fzGrid fzAgent>`, `<fz-date-picker fzAgent>`…
 * Works on native inputs (text, email, number, range, checkbox, switch, radio…), textareas, single
 * selects and buttons, and on the element that carries the role: combobox (select, multiselect,
 * combobox input), listbox (chips too), tablist, tree, grid (its rows and the controls in its cells),
 * menubar, a button that opens a menu, a right-click area (`fzContextMenu`); and on a date picker, a
 * calendar and a tag input. On a component whose host has no role, it takes the first control inside
 * (`fz-chip-listbox` → its listbox).
 * Mark containers with `data-agent-hidden` (out of reach), `data-agent-confirm` (a person must
 * approve) or `data-agent-secret` (value never read). The first two also work on one tab, option,
 * menu item or grid row. Not on `fz-select-item`, `fz-chip` or a tree's nodes, which are data and
 * leave no element to mark: mark the whole control.
 */
@Directive({
  selector: '[fzAgent]',
  host: { '(input)': 'agent.changed(this)', '(change)': 'agent.changed(this)' },
})
export class FzAgentControl {
  readonly ref = `e${++nextRef}`;
  readonly el: Control = inject(ElementRef).nativeElement;
  protected readonly agent = inject(FzAgent);

  /** The element agents act on: the host, or the first control inside it. */
  get target(): Control {
    if (kindOf(this.el)) return this.el;
    return [...this.el.querySelectorAll<Control>(CONTROLS)].find((e) => kindOf(e)) ?? this.el;
  }

  constructor() {
    // Browser only (the page may be prerendered), and after fzField has wired the labels.
    afterNextRender(() => this.agent.register(this));
    inject(DestroyRef).onDestroy(() => this.agent.unregister(this));
  }
}

function describe(control: Pick<FzAgentControl, 'ref' | 'target'>): FzAgentNode | null {
  const el = control.target;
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
      state['value'] = kind === 'slider' && input.value !== '' ? Number(input.value) : input.value;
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
        const options = nativeOptions(el);
        state['value'] = squash(options.find((o) => o.selected)?.text ?? '');
        state['options'] = options.map((o) => squash(o.text));
        actions = ['select'];
        break;
      }
      // A select shows its value as text (or a placeholder, marked data-placeholder); an input in its value.
      state['value'] = el instanceof HTMLInputElement ? el.value : el.querySelector('[data-placeholder]') ? '' : nameText(el);
      // An open list shows its options; a closed select lists them in data-options (its items are not in the DOM).
      const list = popupOf(el);
      const options = list ? optionsOf(list).map(nameText) : listed(el);
      if (options) state['options'] = options;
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
    case 'listbox':
    case 'tree': {
      const items = kind === 'tree' ? treeItems(el) : optionsOf(el);
      const text = (i: HTMLElement) => (kind === 'tree' ? pathOf(el, i) : nameText(i));
      const selected = items.filter((i) => i.getAttribute('aria-selected') === 'true').map(text);
      const multi = el.getAttribute('aria-multiselectable') === 'true';
      state['value'] = multi ? selected : (selected[0] ?? '');
      // a tree lists only the items shown: children render while their parent is expanded
      state['options'] = items.map(text);
      actions = [...(multi ? ['select', 'deselect'] : ['select']), ...(kind === 'tree' ? ['expand', 'collapse'] : [])] as FzAgentAction[];
      break;
    }
    case 'grid': {
      const rows = gridRows(el);
      const heads = headerCells(el);
      const titles = heads.map(cellTitle);
      state['columns'] = titles;
      // shortcut: only the rows on the page (pagination, virtual scrolling); page through with the pagination's buttons.
      state['rows'] = rows.map(rowText);
      state['selected'] = rows.filter(rowSelected).map(rowText);
      const sorted = heads.findIndex((h) => /cending$/.test(h.getAttribute('aria-sort') ?? ''));
      if (sorted >= 0) state['sort'] = `${titles[sorted]} ${heads[sorted].getAttribute('aria-sort')}`;
      // what args.column can name, with the actions each takes
      state['headerControls'] = cellControls([heads], titles);
      state['cellControls'] = cellControls(rows.map(rowCells), titles, rows.map(rowBox));
      actions = ['select', 'deselect'];
      break;
    }
    case 'date':
      state['value'] = el.getAttribute('data-date-picker') ?? el.querySelector('[data-date][aria-selected=true]')?.getAttribute('data-date') ?? '';
      actions = ['set'];
      break;
    case 'tags':
      state['value'] = tags(el).map(nameText);
      actions = ['add', 'remove'];
      break;
    case 'contextmenu':
      actions = ['choose'];
      break;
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
  if (secret) {
    if ('value' in state) state['filled'] = Array.isArray(state['value']) ? state['value'].length > 0 : state['value'] !== '';
    for (const key of ['value', 'checked', 'indeterminate', 'rows', 'selected', 'pressed']) delete state[key];
  }
  // A tag input is named, described and disabled through its text field.
  const named: Control = (kind === 'tags' && el.querySelector('input')) || el;
  // a disabled grid cell, or grid, disables the control inside
  const disabled = isDisabled(named) || !!named.closest('[role=grid][aria-disabled=true], [role=grid] [aria-disabled=true]');
  const readonly = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.readOnly && !['checkbox', 'radio'].includes(el.type) : false;
  if (disabled) state['disabled'] = true;
  if (readonly) state['readonly'] = true;
  if ('required' in named && named.required) state['required'] = true;
  if (named.getAttribute('aria-invalid') === 'true') state['invalid'] = true;

  const description = textOf(named, 'aria-describedby');
  return {
    ref: control.ref,
    kind,
    label: labelOf(named),
    ...(description && { description }),
    state,
    actions: disabled || readonly ? [] : actions,
    ...(el.closest('[data-agent-confirm]') && { confirm: true as const }),
    ...(secret && { secret: true as const }),
  };
}

/** What counts as a change: not what the control offers (a popup's options while open, a grid's controls). */
function stateKey(node: FzAgentNode | null) {
  return JSON.stringify(node && { ...node.state, options: undefined, headerControls: undefined, cellControls: undefined });
}

/**
 * What a step acts on: the control, or the one inside a grid cell. Found before `allow` is asked, so
 * the policy sees the cell's own control, or the row's, with its `data-agent-confirm`.
 */
function locate(control: FzAgentControl, step: FzAgentStep): { el: Control; node: FzAgentNode } | string {
  const el = control.target;
  const node = describe(control)!;
  const { row, column, value } = step.args ?? {};
  if (node.kind !== 'grid') {
    // One item may be guarded, not the whole control: any item the step may mean counts.
    const named = [value].flat().map((v) => squash(String(v ?? '')).toLowerCase());
    if (itemsOf(el, node.kind).some((i) => i.closest('[data-agent-confirm]') && namesOf(el, i).some((n) => named.includes(n.toLowerCase())))) node.confirm = true;
    return { el, node };
  }
  if (row !== undefined || column !== undefined) {
    const cell = cellControl(el, row, column);
    return typeof cell === 'string' ? cell : { el: cell, node: describe({ ref: control.ref, target: cell })! };
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const found = findRow(el, String(value));
    if (typeof found !== 'string' && (rowBox(found) ?? found).closest('[data-agent-confirm]')) node.confirm = true;
  }
  return { el, node };
}

function kindOf(el: HTMLElement): FzAgentKind | null {
  const role = el.getAttribute('role');
  if (el.hasAttribute('data-chip-input')) return 'tags';
  if (el.hasAttribute('data-context-menu')) return 'contextmenu';
  if (el instanceof HTMLTextAreaElement) return 'textbox';
  if (el instanceof HTMLSelectElement) return el.multiple ? null : 'combobox';
  if (el instanceof HTMLButtonElement) return el.hasAttribute('data-date-picker') ? 'date' : 'button';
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
  if (role === 'grid') return el.querySelector('[data-date]') ? 'date' : 'grid';
  return role === 'combobox' || role === 'listbox' || role === 'tablist' || role === 'tree' || role === 'menubar' || role === 'button' ? role : null;
}

/** The accessible name, in the order a browser computes it (simplified). */
function labelOf(el: Control): string {
  const name =
    // without the control's own text: a date picker's name is "Due 3 Mar 2026", its value is in the state
    textOf(el, 'aria-labelledby', el.id) ||
    squash(el.getAttribute('aria-label') ?? '') ||
    [...('labels' in el && el.labels instanceof NodeList ? el.labels : [])].map((l) => squash(l.textContent ?? '')).join(' ') ||
    (el instanceof HTMLButtonElement || el.getAttribute('role') === 'button' ? nameText(el) : '') ||
    (el instanceof HTMLInputElement && ['button', 'submit', 'reset'].includes(el.type) ? el.value : '') ||
    squash(el.title || el.getAttribute('placeholder') || '') ||
    // a right-click area is named by what it shows, unless it has a label
    (el.hasAttribute('data-context-menu') ? clip(nameText(el)) : '');
  return name.trim();
}

function textOf(el: HTMLElement, attribute: string, skip?: string): string {
  const ids = el.getAttribute(attribute)?.split(/\s+/).filter((id) => id && id !== skip) ?? [];
  return squash(ids.map((id) => el.ownerDocument.getElementById(id)?.textContent ?? '').join(' '));
}

/**
 * The text a person reads in an element: what is aria-hidden inside it (icons, shortcuts) is
 * skipped, and so are a nested group (a tree item's children), a popup, and what agents must not see.
 */
function nameText(el: HTMLElement): string {
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let text = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const skip = node.parentElement?.closest(`${HIDDEN}, ${POPUP}, [role=group], [data-agent-secret]`);
    if (!skip || skip === el || !el.contains(skip)) text += node.textContent;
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

/** What is inside a control and not kept from agents. */
function reach<T extends HTMLElement>(items: Iterable<T>): T[] {
  return [...items].filter((i) => !i.closest('[data-agent-hidden]'));
}

/** A step on an item a person must approve, when only the control was approved (the item was in a closed popup). */
function refused(item: HTMLElement, node: FzAgentNode): string | undefined {
  if (!node.confirm && item.closest('[data-agent-confirm]')) return `"${nameText(item)}" needs a person's approval: put data-agent-confirm around the whole control.`;
  return undefined;
}

/** The items a control shows without opening anything. */
function itemsOf(el: Control, kind: FzAgentKind): HTMLElement[] {
  if (el instanceof HTMLSelectElement) return nativeOptions(el);
  return kind === 'tablist' ? ownTabs(el) : kind === 'tree' ? treeItems(el) : kind === 'listbox' ? optionsOf(el) : kind === 'menubar' ? menuItems(el) : [];
}

/** Every name a step can give an item. */
function namesOf(el: HTMLElement, item: HTMLElement): string[] {
  return [nameText(item), squash(item.getAttribute('aria-label') ?? ''), pathOf(el, item), ...(item instanceof HTMLOptionElement ? [item.value, squash(item.text)] : [])].filter(Boolean);
}

function optionsOf(list: HTMLElement): HTMLElement[] {
  return reach(list.querySelectorAll<HTMLElement>('[role=option]')).filter((o) => o.closest('[role=listbox]') === list);
}

function nativeOptions(select: HTMLSelectElement): HTMLOptionElement[] {
  return reach(select.options);
}

function treeItems(tree: HTMLElement): HTMLElement[] {
  return reach(tree.querySelectorAll<HTMLElement>('[role=treeitem]')).filter((i) => i.closest('[role=tree]') === tree);
}

/** "src / app / main.ts": the item's label after its parents'. */
function pathOf(tree: HTMLElement, item: HTMLElement): string {
  const labels: string[] = [];
  for (let i: HTMLElement | null = item; i && tree.contains(i) && i !== tree; i = i.parentElement?.closest<HTMLElement>('[role=treeitem]') ?? null) labels.unshift(nameText(i));
  return labels.join(' / ');
}

/** Body rows: a header row has column headers, not cells. */
function gridRows(grid: HTMLElement): HTMLElement[] {
  return [...grid.querySelectorAll<HTMLElement>('[role=row]')].filter(
    (r) => r.closest('[role=grid]') === grid && !r.closest(HIDDEN) && r.querySelector('[role=gridcell], [role=rowheader]'),
  );
}

function rowCells(row: HTMLElement): HTMLElement[] {
  return [...row.querySelectorAll<HTMLElement>('[role=gridcell], [role=rowheader]')];
}

// shortcut: a cell belongs to the column at its position; count spans if grids with colspan or two header rows need it.
function headerCells(grid: HTMLElement): HTMLElement[] {
  return [...grid.querySelectorAll<HTMLElement>('[role=columnheader]')].filter((c) => c.closest('[role=grid]') === grid);
}

/** A hidden column keeps its place, without its title. */
function cellTitle(head: HTMLElement): string {
  return head.closest(HIDDEN) ? '' : nameText(head);
}

/** The controls in a cell: not the parts of one (a tag input's buttons), nor what a popup holds. */
function controlsIn(cell: HTMLElement): Control[] {
  const all = [...cell.querySelectorAll<Control>(CONTROLS)].filter((e) => {
    const popup = e.parentElement?.closest(POPUP);
    return kindOf(e) && !e.closest(HIDDEN) && !(popup && cell.contains(popup));
  });
  return all.filter((e) => !all.some((other) => other !== e && other.contains(e)));
}

/** The checkbox that selects the row: in a column without a title. One with a title ("Active") is data. */
function rowBox(row: HTMLElement): HTMLInputElement | undefined {
  const heads = headerCells(row.closest<HTMLElement>('[role=grid]')!);
  return rowCells(row)
    .filter((_, i) => !heads[i] || !cellTitle(heads[i]))
    .flatMap(controlsIn)
    .find((c): c is HTMLInputElement => c instanceof HTMLInputElement && c.type === 'checkbox');
}

/** What a cell shows: the value of the controls in it, else its text, else whether its checkbox is checked. */
function cellText(cell: HTMLElement): string {
  if (cell.closest(`${HIDDEN}, [data-agent-secret]`)) return '';
  const controls = controlsIn(cell);
  const states = controls.map((target) => describe({ ref: '', target })!.state);
  const values = states.filter((s) => 'value' in s || 'filled' in s).map((s) => [s['value'] ?? ''].flat().join(', '));
  if (values.length) return values.filter(Boolean).join(', ');
  const box = states.findIndex((s) => 'checked' in s);
  const checked = box < 0 || controls[box] === rowBox(cell.closest<HTMLElement>('[role=row]')!) ? '' : states[box]['checked'] ? 'checked' : 'unchecked';
  return nameText(cell) || checked;
}

/** "INV-001 | Paid | $250": the row's non-empty cells. */
function rowText(row: HTMLElement): string {
  return rowCells(row).map(cellText).filter(Boolean).join(' | ');
}

function rowSelected(row: HTMLElement): boolean {
  const box = rowBox(row);
  return box ? box.checked : row.getAttribute('aria-selected') === 'true' || rowCells(row).some((c) => c.getAttribute('aria-selected') === 'true');
}

/** The one row a text names (the whole row, or one of its cells), or what is wrong with the text. */
function findRow(grid: HTMLElement, text: string): HTMLElement | string {
  const rows = gridRows(grid);
  const want = squash(text).toLowerCase();
  const matches = rows.filter((r) => rowText(r).toLowerCase() === want || rowCells(r).some((c) => cellText(c).toLowerCase() === want));
  if (want && matches.length === 1) return matches[0];
  const list = (matches.length ? matches : rows).slice(0, 10).map(rowText).join('; ');
  return matches.length ? `${matches.length} rows match "${text}": ${list}. Use a cell only one row has.` : `No row has "${text}". Rows: ${list || 'none'}.`;
}

/** The control a step names by row and column, or what is wrong with them. */
function cellControl(grid: HTMLElement, row: unknown, column: unknown): Control | string {
  if (column === undefined) return 'Give args.column: the title of a column, or the label of a control in the row.';
  const found = row === undefined ? null : findRow(grid, String(row));
  if (typeof found === 'string') return found;
  const titles = headerCells(grid).map(cellTitle);
  const cells = found ? rowCells(found) : headerCells(grid);
  const want = squash(String(column)).toLowerCase();
  const named = cells.flatMap((cell, i) => controlsIn(cell).map((control, _, all) => ({ control, title: all.length === 1 ? (titles[i] ?? '') : '', label: labelOf(control) })));
  const byTitle = named.filter((c) => want && c.title.toLowerCase() === want);
  const matches = byTitle.length ? byTitle : named.filter((c) => want && c.label.toLowerCase() === want);
  if (matches.length === 1) return matches[0].control;
  const where = found ? ` in the row "${row}"` : ' in the header';
  return `${matches.length ? `${matches.length} controls are called` : 'No control'} "${column}"${where}. Controls: ${named.map((c) => c.title || c.label).join(', ') || 'none'}.`;
}

/** "City: set, clear": each control the rows hold, once, by the name args.column takes. */
function cellControls(rows: HTMLElement[][], titles: string[], boxes: (HTMLElement | undefined)[] = []): string[] {
  const names = rows.flatMap((cells) =>
    cells.flatMap((cell, i) =>
      controlsIn(cell).flatMap((target, _, all) => {
        const { label, actions } = describe({ ref: '', target })!;
        return actions.length && !boxes.includes(target) ? `${(all.length === 1 && titles[i]) || label}: ${actions.join(', ')}` : [];
      }),
    ),
  );
  return [...new Set(names)];
}

/** The option labels a closed select lists in data-options (JSON), if any. */
function listed(el: HTMLElement): string[] | undefined {
  try {
    const options: unknown = JSON.parse(el.getAttribute('data-options') ?? 'null');
    return Array.isArray(options) ? options.map(String) : undefined;
  } catch {
    return undefined;
  }
}

function clip(text: string, max = 80) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function tags(el: HTMLElement): HTMLElement[] {
  return [...el.querySelectorAll<HTMLElement>('li')];
}

/** A menu's own items: a submenu sits inside its parent menu in the DOM. */
function menuItems(menu: HTMLElement): HTMLElement[] {
  return reach(menu.querySelectorAll<HTMLElement>('[role^=menuitem]')).filter((i) => i.parentElement?.closest('[role=menu], [role=menubar]') === menu);
}

function ownTabs(list: HTMLElement): HTMLElement[] {
  return reach(list.querySelectorAll<HTMLElement>('[role=tab]')).filter((t) => t.closest('[role=tablist]') === list);
}

function selectNative(select: HTMLSelectElement, label: string): string | void {
  const want = label.trim().toLowerCase();
  const options = nativeOptions(select);
  const option = options.find((o) => !o.disabled && (o.value.toLowerCase() === want || squash(o.text).toLowerCase() === want));
  if (!option) return `No option "${label}". Options: ${options.map((o) => squash(o.text)).join(', ')}.`;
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
function press(el: HTMLElement, options: MouseEventInit = {}, type = 'click') {
  const init = { bubbles: true, cancelable: true, composed: true, button: 0, buttons: 1, detail: 1, ...options };
  const Pointer = typeof PointerEvent === 'undefined' ? MouseEvent : PointerEvent;
  el.dispatchEvent(new Pointer('pointerdown', init));
  el.dispatchEvent(new MouseEvent('mousedown', init));
  el.dispatchEvent(new Pointer('pointerup', init));
  el.dispatchEvent(new MouseEvent('mouseup', init));
  // A dispatched click still runs a native control's activation (toggle, submit), and keeps the modifiers.
  el.dispatchEvent(new MouseEvent(type, init));
}

function key(el: HTMLElement, name: string, shiftKey = false) {
  el.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey, bubbles: true, cancelable: true }));
}

function escape(el: HTMLElement) {
  key(el, 'Escape');
}

export const FZ_AGENT = [FzAgentControl] as const;

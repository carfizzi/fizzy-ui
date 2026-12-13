<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/carfizzi/fizzy-ui/main/.github/logo-dark.svg">
    <img src="https://raw.githubusercontent.com/carfizzi/fizzy-ui/main/.github/logo-light.svg" width="96" height="96" alt="">
  </picture>
</p>

<h1 align="center">fizzy-ui</h1>

<p align="center">
  Accessible Angular components you copy into your project and own.<br>
  Built on <a href="https://angular.dev/guide/aria/overview"><code>@angular/aria</code></a>, styled with Tailwind v4.
</p>

<p align="center">
  <a href="https://carfizzi.github.io/fizzy-ui/"><strong>Documentation</strong></a> ·
  <a href="https://carfizzi.github.io/fizzy-ui/components/accordion">Components</a> ·
  <a href="https://carfizzi.github.io/fizzy-ui/installation">Installation</a> ·
  <a href="https://carfizzi.github.io/fizzy-ui/agent">AI agent demo</a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/fizzy-ui"><img src="https://img.shields.io/npm/v/fizzy-ui" alt="npm version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/npm/l/fizzy-ui" alt="MIT license"></a>
</p>

```sh
npx fizzy-ui init
npx fizzy-ui add button dialog tabs
```

## Why fizzy-ui

- **Accessible by default, and checked.** Keyboard, focus and ARIA come from Angular Aria and the CDK, following the WAI-ARIA patterns. Every component has tests for its keyboard and ARIA behavior; [axe-core](https://github.com/dequelabs/axe-core) runs on every docs page and example, with menus, dialogs and popups open too, and the site is not deployed while it finds a violation. Every color preset meets WCAG AA contrast, motion turns into fades under Reduce Motion, and each component page lists its keys, roles and ARIA attributes.
- **The code is yours.** Like [shadcn/ui](https://ui.shadcn.com), the CLI copies the source into your app. Nothing to upgrade at runtime and no wrapper to fight: change a component by editing its file.
- **Your users can put an AI on it.** Mark a control with `fzAgent` and any model can read and use it, the way a person would: it picks from your select, moves your calendar, reads your validation errors. Your app decides each step, and a person approves the ones you mark. [Try it with Claude, GPT, Gemini or Grok](https://carfizzi.github.io/fizzy-ui/agent), or see [Agent bridge](#agent-bridge).
- **Updates that keep your edits.** Owning the code doesn't mean losing fixes: `npx fizzy-ui update` three-way merges the registry's new version into your edited files, and `diff` shows what changed first. See [Updating](#updating).
- **Modern Angular.** Standalone components, signals, zoneless-ready, safe with SSR and hydration (the docs site is prerendered). Two-way bindings with `[(value)]`. Right-to-left layouts work out of the box.
- **Your coding assistant knows it.** An MCP server (`npx fizzy-ui mcp`) lets coding agents list, read and add components; [`llms.txt`](https://carfizzi.github.io/fizzy-ui/llms.txt) indexes every component, and each page is also served as Markdown (install command, usage, keyboard, accessibility).
- **Testable.** `npx fizzy-ui add select --harness` also copies an [Angular CDK test harness](https://material.angular.dev/cdk/test-harnesses/overview) for every interactive component, so your tests drive it like a user: `await (await loader.getHarness(FzSelectHarness)).clickOptions({ text: 'Kiwi' })`.
- **Works with your forms.** Every control binds with Signal Forms, Reactive Forms or `ngModel`, including value, disabled and touched state, with no ControlValueAccessor. Put it in `fzField` and the error is announced and marks the control `aria-invalid`.
- **Themeable.** Colors, radius, sizes and motion are CSS variables in one file, with dark mode built in. `npx fizzy-ui init --theme blue` sets a preset (neutral, blue, green, rose, violet, orange), and the [theme editor](https://carfizzi.github.io/fizzy-ui/theming) builds your own; every preset meets WCAG AA contrast, checked by the tests.
- **Motion that feels native.** Spring animations in the style of Apple's guidelines, replaced by fades when the user asks for Reduce Motion.
- **From components to pages.** A [data table](https://carfizzi.github.io/fizzy-ui/components/data-table) (filter, sort, pages, row selection, as signals) and [blocks](https://carfizzi.github.io/fizzy-ui/components/dashboard-block): login, settings, dashboard and a filtered table, copied with everything they use.
- **Nothing but Angular.** The files you copy import only `@angular/*` (and each other), the CLI has zero dependencies, and every release is published from CI with npm provenance.

## Requirements

- Angular 22 (the fizzy-ui version follows Angular: see [Versions](#versions))
- Tailwind CSS v4: `init` installs and configures it

## Getting started

**1. Initialize** once, in the project root:

```sh
npx fizzy-ui init
```

This writes the theme to `src/fizzy.css`, imports Tailwind and the theme in `src/styles.css`, creates `.postcssrc.json` and installs Tailwind.

**2. Add** the components you need:

```sh
npx fizzy-ui add button tabs
```

The files go to `src/app/ui/`. Missing dependencies (`@angular/aria`, `@angular/cdk`) are installed at your Angular version.

**3. Use** them:

```ts
import { Component, signal } from '@angular/core';
import { FZ_BUTTON } from './ui/button';
import { FZ_TABS } from './ui/tabs';

@Component({
  selector: 'app-root',
  imports: [FZ_BUTTON, FZ_TABS],
  template: `
    <div fzTabs>
      <ul fzTabList [(selectedTab)]="tab">
        <li fzTab value="account">Account</li>
        <li fzTab value="password">Password</li>
      </ul>
      <div fzTabPanel value="account"><ng-template ngTabContent>Your account.</ng-template></div>
      <div fzTabPanel value="password"><ng-template ngTabContent>Your password.</ng-template></div>
    </div>
    <button fzButton variant="outline">Save</button>
  `,
})
export class App {
  protected readonly tab = signal<string | undefined>('account');
}
```

## Components

| | |
|---|---|
| **Forms** | button, button-group, input, textarea, label, field, checkbox, switch, radio-group, slider, select, multiselect, combobox, chips, input-group, input-otp, toggle, toggle-group, calendar, date-picker |
| **Overlays** | dialog, alert-dialog, sheet, popover, hover-card, tooltip, menu, context-menu, command, toast, close-button |
| **Navigation** | tabs, menubar, navigation-menu, sidebar, breadcrumb, pagination, stepper, toolbar |
| **Data** | data-table, table, grid, tree, listbox, list-group |
| **Layout and feedback** | accordion, collapsible, card, separator, aspect-ratio, scroll-area, skeleton, avatar, badge, kbd, alert, progress, spinner, empty |
| **AI** | agent |
| **Blocks** | login-block, settings-block, dashboard-block, table-block |

### Forms

```html
<div fzField>
  <label fzLabel>Room</label>
  <fz-select [formField]="booking.room">…</fz-select>   <!-- or [formControl], [(ngModel)] -->
  @if (booking.room().touched() && booking.room().invalid()) {
    <p fzFieldError>Pick a room.</p>
  }
</div>
```

See [Forms](https://carfizzi.github.io/fizzy-ui/forms) in the docs.

### Data table

`npx fizzy-ui add data-table` gives you `fzDataTable`, the table's state as signals (filter, sort, pages, row selection), plus the pieces to draw it with. The markup stays yours:

```ts
table = fzDataTable({ data: this.payments, pageSize: 10, key: (p) => p.id });
```

```html
<input fzInput aria-label="Filter" [value]="table.query()" (input)="table.query.set($any($event.target).value)" />
<table fzGrid aria-label="Payments" [(sort)]="table.sort">
  <tr fzGridRow>
    <th fzGridCell role="columnheader"><button fzGridSort="amount">Amount</button></th>
  </tr>
  @for (p of table.rows(); track p.id) { <tr fzGridRow><td fzGridCell>{{ p.amount }}</td></tr> }
</table>
<fz-pagination [(page)]="table.page" [pageCount]="table.pageCount()" />
```

See [Data table](https://carfizzi.github.io/fizzy-ui/components/data-table) for the full example with selection.

### Agent bridge

Let an AI use the app you built, through the controls it already has:

<a href="https://carfizzi.github.io/fizzy-ui/agent">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/carfizzi/fizzy-ui/main/.github/agent-dark.png">
    <img src="https://raw.githubusercontent.com/carfizzi/fizzy-ui/main/.github/agent-light.png" alt="A chat asks for a double room with breakfast. Next to it, the booking form is filled in, and the assistant asks to allow or deny pressing Book.">
  </picture>
</a>

```sh
npx fizzy-ui add agent
```

**1. Mark** what it may use, and what needs a person's yes:

```html
<input fzInput fzAgent [formField]="f.guest" />
<fz-select fzAgent [formField]="f.room">…</fz-select>
<div data-agent-confirm><button fzButton fzAgent (click)="book()">Book</button></div>
```

**2. Decide.** Every step asks `allow` first; without it, nothing runs:

```ts
const agent = inject(FzAgent);
agent.allow = ({ step, node }) => !node.confirm || this.askThePerson(step, node);
```

**3. Connect a model.** There is no AI in the bridge: it is JSON out, JSON in, so any model that can call functions works. Give it two tools:

```ts
agent.snapshot();
// { nodes: [{ ref: 'e2', kind: 'combobox', label: 'Room', state: { value: '', options: ['Single', 'Double'] }, actions: ['select', 'deselect'] }, …] }

await agent.act({ steps: [
  { ref: 'Guest name', action: 'set', args: { value: 'Ada Lovelace' } },
  { ref: 'Room', action: 'select', args: { value: 'Double' } },
  { ref: 'Book', action: 'press' },
] });
```

The [demo](https://carfizzi.github.io/fizzy-ui/agent) does it with Claude, GPT, Gemini and Grok, with your own API key, and shows the code: the [conversation loop](https://github.com/carfizzi/fizzy-ui/blob/main/src/app/pages/agent-example.ts) and the [four providers](https://github.com/carfizzi/fizzy-ui/blob/main/src/app/pages/agent-providers.ts).

| Control | What a step can do |
|---|---|
| Inputs, checkbox, switch, radio, slider, buttons | `set`, `clear`, `check`, `uncheck`, `press` |
| Select, multiselect, combobox, listbox, chips, tabs | `select` (and `deselect`) by label |
| Date picker, calendar | `set` a date: `'2027-05-14'` |
| Tag input | `add`, `remove` |
| Tree | `select`, `expand`, `collapse`, by label or path: `['src', 'app']` |
| Grid | `select` a row by its text; use the control in a cell with `{ row: 'Ada', column: 'City', value: 'Rome' }` |
| Menu, menubar, context menu | `choose` an item, or a path: `['Share', 'Email']` |

- **It sees what your users see:** accessible names, hints and errors. Hidden, inert and `data-agent-hidden` content is out of reach.
- **Secrets stay secret:** passwords, card numbers, one-time codes and anything in `data-agent-secret` are never read.
- **Your forms don't notice:** steps run through the DOM like clicks and typing, so validation and listeners work as usual.
- **`agent.subscribe()`** tells you what changed, and whether a person or the agent did it.

See [Agent bridge](https://carfizzi.github.io/fizzy-ui/components/agent) in the docs.

### Blocks

Whole pages built from the components, to start from and edit: `login-block`, `settings-block`, `dashboard-block` (sidebar, stat cards, recent orders) and `table-block` (a task list with filters). `add` copies the block and every component it uses:

```sh
npx fizzy-ui add dashboard-block
```

```ts
{ path: '', component: FzDashboardBlock }
```

Previews are in the docs, under [Blocks](https://carfizzi.github.io/fizzy-ui/components/dashboard-block).

`npx fizzy-ui list` prints every name. Each component page in the [docs site](https://carfizzi.github.io/fizzy-ui/) shows a live example, its source, the keyboard interactions and the accessibility notes.

## CLI

| Command | |
|---|---|
| `fizzy-ui init` | Theme, Tailwind setup, imports in `styles.css` |
| `fizzy-ui add <names...>` | Copy components into your project and install their dependencies |
| `fizzy-ui diff [names...]` | Show what changed in the registry for the components you have |
| `fizzy-ui update [names...]` | Bring those changes in, keeping your edits (three-way merge) |
| `fizzy-ui mcp` | Run the MCP server for coding agents (see below) |
| `fizzy-ui list` | Print the available components |

| Option | |
|---|---|
| `--path <dir>` | Where the components live (default `src/app/ui`) |
| `--overwrite` | `add`: replace files that exist (by default they are kept); `update`: replace instead of merging |
| `--harness` | `add`: also copy the component's test harness (`<file>.harness.ts`) |
| `--theme <name>` | `init`: set a color preset in `src/fizzy.css` (neutral, blue, green, rose, violet, orange) |
| `--skip-install` | Do not install npm dependencies |
| `--registry <dir\|url>` | Read components from another registry |

### MCP server

`fizzy-ui mcp` speaks the [Model Context Protocol](https://modelcontextprotocol.io) on stdio, so a coding agent (Claude Code, Cursor, VS Code…) can use fizzy-ui: `list_components`, `get_component` (docs and full source) and `add_components` (into the project, never overwriting a file, never outside it). Start it in your Angular project, with the fizzy-ui major that matches your Angular:

```sh
claude mcp add fizzy-ui -- npx -y fizzy-ui@22 mcp
```

or, in `.mcp.json` (Cursor and others use the same shape):

```json
{ "mcpServers": { "fizzy-ui": { "command": "npx", "args": ["-y", "fizzy-ui@22", "mcp"] } } }
```

## Customizing

- **One component, everywhere:** edit its file in `src/app/ui/`.
- **One use:** add classes on the element; they join the component's own. To override something the component already sets, add `!`: `<fz-select class="w-56!">`.
- **Theme:** edit the variables in `src/fizzy.css` (colors, radius, motion durations). Dark mode: put the `dark` class on `<html>`.
- **Sizes:** controls come in `xs`, `sm`, `md` (default) and `lg`. Set `size` on one, or `data-size` on any container to size everything inside it:

  ```html
  <form data-size="sm">…</form>
  ```

## Updating

Your copies never change by themselves. To take a newer version:

```sh
npx fizzy-ui@latest diff            # what changed in the registry, for the components you have
npx fizzy-ui@latest update          # bring it in and keep your edits
npx fizzy-ui@latest update select   # or only some
```

`update` is a three-way merge (with git) between your file, the registry's new version and the version you started from, which `add` and `update` keep in `.fizzy-ui/`: commit that folder. Where both sides changed the same lines, the file gets conflict markers to resolve. Files added before 22.4 have no base, so `update` leaves an edited one alone until you pass `--overwrite`. `npx fizzy-ui init --overwrite` replaces the theme.

## Versions

The major version is the Angular version the components are written for: fizzy-ui 22 is for Angular 22. Minor versions add components and features, patches fix bugs. On another Angular version, run the matching CLI (`npx fizzy-ui@22`); the CLI warns when they differ.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) to run the docs site and the tests, and to add a component.

## License

[MIT](LICENSE)

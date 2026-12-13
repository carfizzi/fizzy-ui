import { Component, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CodeBlock } from '../code-block';
import { AgentExample } from './agent-example';

@Component({
  imports: [AgentExample, CodeBlock, RouterLink],
  template: `
    <article class="flex max-w-4xl flex-col gap-6">
      <h1 class="text-3xl font-bold tracking-tight">AI agent</h1>
      <p class="text-lg text-muted-foreground">Claude fills in a form by using its controls, and asks before it books.</p>
      <p class="max-w-2xl">
        The <a routerLink="/components/agent" class="underline underline-offset-4">agent bridge</a> gives a model two tools:
        <code class="rounded bg-muted px-1">snapshot</code> reads the controls marked
        <code class="rounded bg-muted px-1">fzAgent</code>, <code class="rounded bg-muted px-1">act</code> uses them. Nothing in the
        form is written for Claude: it reads the labels, options and errors you see, and works the same select and calendar.
      </p>

      <div class="rounded-lg border p-6"><app-agent-example /></div>

      <h2 class="mt-4 text-xl font-semibold tracking-tight">How it works</h2>
      <ol class="max-w-2xl list-decimal space-y-1 pl-6">
        <li>Your message goes to Claude with the two tools.</li>
        <li>Claude asks for a snapshot, then sends steps such as "select Double in Room".</li>
        <li>Each step passes through <code class="rounded bg-muted px-1">allow</code>. Book sits in <code class="rounded bg-muted px-1">data-agent-confirm</code>, so it waits for you.</li>
        <li>The result, validation errors included, goes back to Claude, which corrects itself or answers.</li>
      </ol>
      <p class="max-w-2xl">
        This page calls Claude from the browser with your own key, because it has no server. In your app, keep the key on your server
        and send the messages through it; the bridge stays in the page.
      </p>
      @if (source.hasValue()) {
        <app-code-block [code]="source.value()" label="AI agent example" />
      }
    </article>
  `,
})
export class AgentPage {
  protected readonly source = resource({
    loader: () => import('./agent-example', { with: { loader: 'text' } }).then((m) => (m as unknown as { default: string }).default),
  });
}

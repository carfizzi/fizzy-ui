import { Component, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CodeBlock } from '../code-block';
import { AgentExample } from './agent-example';

@Component({
  imports: [AgentExample, CodeBlock, RouterLink],
  template: `
    <article class="flex max-w-4xl flex-col gap-6">
      <h1 class="text-3xl font-bold tracking-tight">AI agent</h1>
      <p class="text-lg text-muted-foreground">A model fills in a form by using its controls, and asks before it books.</p>
      <p class="max-w-2xl">
        The <a routerLink="/components/agent" class="underline underline-offset-4">agent bridge</a> gives a model two tools:
        <code class="rounded bg-muted px-1">snapshot</code> reads the controls marked
        <code class="rounded bg-muted px-1">fzAgent</code>, <code class="rounded bg-muted px-1">act</code> uses them. Nothing in the
        form is written for it: the model reads the labels, options and errors you see, and works the same select and calendar.
      </p>

      <div class="rounded-lg border p-6"><app-agent-example /></div>

      <h2 class="mt-4 text-xl font-semibold tracking-tight">How it works</h2>
      <ol class="max-w-2xl list-decimal space-y-1 pl-6">
        <li>Your message goes to the model with the two tools.</li>
        <li>The model asks for a snapshot, then sends steps such as "select Double in Room".</li>
        <li>Each step passes through <code class="rounded bg-muted px-1">allow</code>. Book sits in <code class="rounded bg-muted px-1">data-agent-confirm</code>, so it waits for you.</li>
        <li>The result, validation errors included, goes back to the model, which corrects itself or answers.</li>
      </ol>
      <h2 class="mt-4 text-xl font-semibold tracking-tight">Any model</h2>
      <p class="max-w-2xl">
        The bridge has no AI in it: JSON out, JSON in. Any model that can call functions works, and only
        <code class="rounded bg-muted px-1">agent-providers.ts</code> below knows which one it is. Claude, GPT, Gemini and Grok
        take the same two tools, in three message formats.
      </p>
      <p class="max-w-2xl">
        This page calls the model from the browser with your own key, because it has no server. In your app, keep the key on your server
        and send the messages through it; the bridge stays in the page.
      </p>
      @if (source.hasValue()) {
        <app-code-block [code]="source.value()[0]" label="agent-example.ts" />
        <app-code-block [code]="source.value()[1]" label="agent-providers.ts" />
      }
    </article>
  `,
})
export class AgentPage {
  protected readonly source = resource({
    loader: () =>
      Promise.all([import('./agent-example', { with: { loader: 'text' } }), import('./agent-providers', { with: { loader: 'text' } })]).then((files) =>
        files.map((m) => (m as unknown as { default: string }).default),
      ),
  });
}

import { Component, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { FZ_BADGE } from '../../registry/ui/badge';
import { FZ_BUTTON } from '../../registry/ui/button';
import { FZ_DIALOG, FzDialog } from '../../registry/ui/dialog';
import { FZ_COMMAND } from '../../registry/ui/command';
import { FZ_KBD } from '../../registry/ui/kbd';
import { DialogRef } from '@angular/cdk/dialog';
import cli from '../../cli/package.json';
import { DOCS } from './docs';
import { Logo } from './logo';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, NgTemplateOutlet, FZ_BADGE, FZ_BUTTON, FZ_DIALOG, FZ_COMMAND, FZ_KBD, Logo],
  templateUrl: './app.html',
  host: { '(document:keydown)': 'onKeydown($event)' },
})
export class App {
  protected readonly docs = DOCS.filter((d) => !d.block);
  protected readonly blocks = DOCS.filter((d) => d.block);
  /** The CLI version this site documents (cli/package.json, bumped by npm run release). */
  protected readonly version = cli.version;
  protected readonly guides = [
    { path: '/introduction', title: 'Introduction' },
    { path: '/installation', title: 'Installation' },
    { path: '/forms', title: 'Forms' },
    { path: '/theming', title: 'Theming' },
    { path: '/agent', title: 'AI agent' },
  ];
  // Read after the first render: the prerendered page can't know the visitor's theme (index.html sets it).
  protected readonly dark = signal(false);
  private readonly doc = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly search = viewChild.required('search', { read: FzDialog });
  private searchRef?: DialogRef;

  constructor() {
    afterNextRender(() => this.dark.set(this.doc.documentElement.classList.contains('dark')));
  }

  // ⌘K / Ctrl+K opens the search from anywhere.
  protected onKeydown(event: KeyboardEvent) {
    if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
    event.preventDefault();
    this.openSearch();
  }

  protected openSearch() {
    if (this.searchRef) return; // already open
    const ref = (this.searchRef = this.search().open());
    ref.closed.subscribe(() => (this.searchRef = undefined));
  }

  protected go(path: string) {
    void this.router.navigateByUrl(path);
    this.searchRef?.close();
  }

  protected closeOnLink(event: Event, nav: FzDialog) {
    if ((event.target as Element).closest('a')) nav.close();
  }

  protected toggleDark() {
    const dark = this.doc.documentElement.classList.toggle('dark');
    this.dark.set(dark);
    try {
      localStorage.setItem('theme', dark ? 'dark' : 'light');
    } catch {} // storage blocked: the choice just lasts for this visit
  }
}

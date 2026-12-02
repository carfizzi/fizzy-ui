import { Component, inject, input, linkedSignal, output } from '@angular/core';
import { FormField, FormRoot, email, form, required } from '@angular/forms/signals';
import { FZ_BUTTON } from './button';
import { FZ_CARD } from './card';
import { FZ_FIELD } from './field';
import { FZ_INPUT } from './input';
import { FZ_LABEL } from './label';
import { FZ_SELECT } from './select';
import { FZ_SWITCH } from './switch';
import { FZ_TEXTAREA } from './textarea';
import { FzToaster } from './toast';

export interface FzSettings {
  name: string;
  email: string;
  bio: string;
  language: string;
  productUpdates: boolean;
  securityAlerts: boolean;
  weeklyDigest: boolean;
}

/**
 * An account settings page (a block: edit it freely): profile and notifications in one form. `[settings]`
 * fills it; Save checks it, shows a toast and emits `(save)` with the new values.
 */
@Component({
  selector: 'fz-settings-block',
  imports: [FormField, FormRoot, FZ_BUTTON, FZ_CARD, FZ_FIELD, FZ_INPUT, FZ_LABEL, FZ_SELECT, FZ_SWITCH, FZ_TEXTAREA],
  host: { class: 'block min-h-svh w-full bg-muted/40 p-6' },
  template: `
    <form [formRoot]="form" class="mx-auto flex max-w-2xl flex-col gap-6">
      <header class="flex flex-col gap-1">
        <h1 class="text-2xl font-semibold tracking-tight">Settings</h1>
        <p class="text-sm text-muted-foreground">Manage your profile and what we send you.</p>
      </header>

      <section fzCard aria-labelledby="fz-settings-profile">
        <div fzCardHeader>
          <h2 fzCardTitle id="fz-settings-profile">Profile</h2>
          <p fzCardDescription>How others see you.</p>
        </div>
        <div fzCardContent class="grid gap-4 sm:grid-cols-2">
          <div fzField>
            <label fzLabel>Name</label>
            <input fzInput autocomplete="name" [formField]="form.name" />
            @if (form.name().touched() && form.name().invalid()) {
              <p fzFieldError>Enter your name.</p>
            }
          </div>
          <div fzField>
            <label fzLabel>Email</label>
            <input fzInput type="email" autocomplete="email" [formField]="form.email" />
            @if (form.email().touched() && form.email().invalid()) {
              <p fzFieldError>Enter an email address like name&#64;example.com.</p>
            }
          </div>
          <div fzField class="sm:col-span-2">
            <label fzLabel>Bio</label>
            <textarea fzTextarea rows="3" [formField]="form.bio"></textarea>
            <p fzFieldDescription>A sentence or two for your profile page.</p>
          </div>
          <div fzField>
            <label fzLabel>Language</label>
            <fz-select [formField]="form.language">
              <fz-select-item value="en" label="English" />
              <fz-select-item value="it" label="Italiano" />
              <fz-select-item value="de" label="Deutsch" />
              <fz-select-item value="fr" label="Français" />
            </fz-select>
          </div>
        </div>
      </section>

      <section fzCard aria-labelledby="fz-settings-notifications">
        <div fzCardHeader>
          <h2 fzCardTitle id="fz-settings-notifications">Notifications</h2>
          <p fzCardDescription>Email we send you.</p>
        </div>
        <div fzCardContent class="flex flex-col gap-4">
          <div fzField orientation="horizontal" class="justify-between">
            <label fzLabel>Product updates</label>
            <input type="checkbox" fzSwitch [formField]="form.productUpdates" />
            <p fzFieldDescription>New features and improvements.</p>
          </div>
          <div fzField orientation="horizontal" class="justify-between">
            <label fzLabel>Security alerts</label>
            <input type="checkbox" fzSwitch [formField]="form.securityAlerts" />
            <p fzFieldDescription>Sign-ins from a new device.</p>
          </div>
          <div fzField orientation="horizontal" class="justify-between">
            <label fzLabel>Weekly digest</label>
            <input type="checkbox" fzSwitch [formField]="form.weeklyDigest" />
            <p fzFieldDescription>A summary every Monday.</p>
          </div>
        </div>
      </section>

      <div class="flex justify-end gap-2">
        <button fzButton type="button" variant="outline" (click)="form().reset(settings())">Reset</button>
        <button fzButton type="submit">Save changes</button>
      </div>
    </form>
  `,
})
export class FzSettingsBlock {
  readonly settings = input<FzSettings>({
    name: '',
    email: '',
    bio: '',
    language: 'en',
    productUpdates: true,
    securityAlerts: true,
    weeklyDigest: false,
  });
  readonly save = output<FzSettings>();
  private readonly toaster = inject(FzToaster);
  // A copy you edit; a new [settings] value replaces it.
  private readonly model = linkedSignal(() => this.settings());
  protected readonly form = form(
    this.model,
    (p) => {
      required(p.name);
      required(p.email);
      email(p.email);
    },
    {
      submission: {
        action: async (f) => {
          this.save.emit(f().value());
          this.toaster.show('Settings saved');
          return undefined;
        },
      },
    },
  );
}

export const FZ_SETTINGS_BLOCK = [FzSettingsBlock] as const;

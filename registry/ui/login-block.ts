import { Component, output, signal } from '@angular/core';
import { FormField, FormRoot, email, form, required } from '@angular/forms/signals';
import { FZ_BUTTON } from './button';
import { FZ_CARD } from './card';
import { FZ_CHECKBOX } from './checkbox';
import { FZ_FIELD } from './field';
import { FZ_INPUT } from './input';
import { FZ_LABEL } from './label';

export interface FzLogin {
  email: string;
  password: string;
  remember: boolean;
}

/**
 * A sign-in page (a block: edit it freely). Errors show once a field is left or the form is sent, and
 * `(signIn)` fires only when it is valid. Route to it: `{ path: 'login', component: FzLoginBlock }`.
 */
@Component({
  selector: 'fz-login-block',
  imports: [FormField, FormRoot, FZ_BUTTON, FZ_CARD, FZ_CHECKBOX, FZ_FIELD, FZ_INPUT, FZ_LABEL],
  host: { class: 'flex min-h-svh w-full items-center justify-center bg-muted/40 p-6' },
  template: `
    <form fzCard [formRoot]="login" class="w-full max-w-sm">
      <div fzCardHeader>
        <h1 fzCardTitle class="text-2xl">Sign in</h1>
        <p fzCardDescription>Enter your email and password.</p>
      </div>
      <div fzCardContent class="grid gap-4">
        <div fzField>
          <label fzLabel>Email</label>
          <input fzInput type="email" autocomplete="email" [formField]="login.email" />
          @if (login.email().touched() && login.email().invalid()) {
            <p fzFieldError>Enter an email address like name&#64;example.com.</p>
          }
        </div>
        <div fzField>
          <label fzLabel>Password</label>
          <input fzInput type="password" autocomplete="current-password" [formField]="login.password" />
          @if (login.password().touched() && login.password().invalid()) {
            <p fzFieldError>Enter your password.</p>
          }
        </div>
        <div fzField orientation="horizontal">
          <input type="checkbox" fzCheckbox [formField]="login.remember" />
          <label fzLabel>Remember me</label>
        </div>
      </div>
      <div fzCardFooter>
        <button fzButton type="submit" class="w-full">Sign in</button>
      </div>
    </form>
  `,
})
export class FzLoginBlock {
  readonly signIn = output<FzLogin>();
  private readonly model = signal<FzLogin>({ email: '', password: '', remember: false });
  // Submitting marks every field touched, so the errors show; the action runs only when valid.
  protected readonly login = form(
    this.model,
    (p) => {
      required(p.email);
      email(p.email);
      required(p.password);
    },
    { submission: { action: async (f) => (this.signIn.emit(f().value()), undefined) } },
  );
}

export const FZ_LOGIN_BLOCK = [FzLoginBlock] as const;

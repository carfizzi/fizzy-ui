# Login

> A sign-in page: email, password and remember me, validated with Signal Forms.

`npx fizzy-ui add login-block` copies `login-block.ts`, `button.ts`, `card.ts`, `checkbox.ts`, `field.ts`, `input.ts`, `label.ts` into `src/app/ui/` and installs `@angular/forms`.

## Usage

```ts
import { Component } from '@angular/core';
import { FZ_LOGIN_BLOCK, FzLogin } from './ui/login-block';

// Or route to it: { path: 'login', component: FzLoginBlock }
@Component({
  imports: [FZ_LOGIN_BLOCK],
  template: `<fz-login-block (signIn)="signIn($event)" />`,
})
export class Demo {
  protected signIn(login: FzLogin) {
    console.log('Call your auth service with', login.email);
  }
}
```

## Accessibility

- Every field has a label and the right autocomplete, so password managers fill it.
- Errors appear after leaving a field or sending the form, are announced (role="alert") and mark the field aria-invalid.

## Source

https://raw.githubusercontent.com/carfizzi/fizzy-ui/main/registry/ui/login-block.ts (the file `add` copies; its doc comments describe the inputs)

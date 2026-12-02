# Settings

> An account settings page: profile and notifications in one form, saved with a toast.

`npx fizzy-ui add settings-block` copies `settings-block.ts`, `button.ts`, `card.ts`, `field.ts`, `input.ts`, `label.ts`, `select.ts`, `switch.ts`, `textarea.ts`, `toast.ts` into `src/app/ui/` and installs `@angular/aria`, `@angular/cdk`, `@angular/forms`.

## Usage

```ts
import { Component } from '@angular/core';
import { FZ_SETTINGS_BLOCK, FzSettings } from './ui/settings-block';

@Component({
  imports: [FZ_SETTINGS_BLOCK],
  template: `<fz-settings-block [settings]="settings" (save)="settings = $event" />`,
})
export class Demo {
  // Load these from your API, and save them in (save).
  protected settings: FzSettings = {
    name: 'Ada Byron',
    email: 'ada@example.com',
    bio: 'Wrote the first program.',
    language: 'en',
    productUpdates: true,
    securityAlerts: true,
    weeklyDigest: false,
  };
}
```

## Accessibility

- Each section is a region named by its heading; switches are labelled and described by their field.
- Saving is confirmed with a toast, which screen readers announce.

## Source

https://raw.githubusercontent.com/carfizzi/fizzy-ui/main/registry/ui/settings-block.ts (the file `add` copies; its doc comments describe the inputs)

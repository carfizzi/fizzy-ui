import { Component } from '@angular/core';
import { FZ_SETTINGS_BLOCK, FzSettings } from '../../../registry/ui/settings-block';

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

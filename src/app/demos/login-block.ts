import { Component } from '@angular/core';
import { FZ_LOGIN_BLOCK, FzLogin } from '../../../registry/ui/login-block';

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

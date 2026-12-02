import { Component } from '@angular/core';
import { FZ_DASHBOARD_BLOCK } from '../../../registry/ui/dashboard-block';

// Or route to it: { path: '', component: FzDashboardBlock }
@Component({
  imports: [FZ_DASHBOARD_BLOCK],
  template: `<fz-dashboard-block />`,
})
export class Demo {}

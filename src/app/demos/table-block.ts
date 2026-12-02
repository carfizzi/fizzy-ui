import { Component } from '@angular/core';
import { FZ_TABLE_BLOCK } from '../../../registry/ui/table-block';

// Or route to it: { path: 'tasks', component: FzTableBlock }
@Component({
  imports: [FZ_TABLE_BLOCK],
  template: `<fz-table-block />`,
})
export class Demo {}

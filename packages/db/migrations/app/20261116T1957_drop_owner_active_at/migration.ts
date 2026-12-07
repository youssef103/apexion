#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/a3cb8e7e371862bfe6235444a4fa0cb28cb91169f51dfbfd4eae005e153fc4ac/contract';
import startContract from '../../snapshots/a3cb8e7e371862bfe6235444a4fa0cb28cb91169f51dfbfd4eae005e153fc4ac/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/ae6a404289251d3371ee33203f6d1366977013539e3f4252d157c19ffa1f5c0c/contract';
import endContract from '../../snapshots/ae6a404289251d3371ee33203f6d1366977013539e3f4252d157c19ffa1f5c0c/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [this.dropColumn({ schema: 'public', table: 'workspaces', column: 'owner_active_at' })];
  }
}

MigrationCLI.run(import.meta.url, M);

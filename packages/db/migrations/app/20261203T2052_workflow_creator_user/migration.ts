#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/76ce89f398beb3367521688ba0d87e2d9e75ca77506628d2480ace76895070d8/contract';
import startContract from '../../snapshots/76ce89f398beb3367521688ba0d87e2d9e75ca77506628d2480ace76895070d8/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/cef4ae94b918191eb9282168a5f33c44854f4c77a9d994fef4f5f49bdc93f518/contract';
import endContract from '../../snapshots/cef4ae94b918191eb9282168a5f33c44854f4c77a9d994fef4f5f49bdc93f518/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'workflows',
        column: col('created_by_user_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/fb98977b50fa2a17a34b09da6ee4375bfbbb97408daeb81533eb3f08e98b41d7/contract';
import startContract from '../../snapshots/fb98977b50fa2a17a34b09da6ee4375bfbbb97408daeb81533eb3f08e98b41d7/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/1630efd2f54d571883e7d8e6642573dee7cf62140c998f11d7ecfa462f46f82f/contract';
import endContract from '../../snapshots/1630efd2f54d571883e7d8e6642573dee7cf62140c998f11d7ecfa462f46f82f/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'widgets',
        column: col('lead_capture', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

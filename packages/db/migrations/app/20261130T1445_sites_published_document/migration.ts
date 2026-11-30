#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/f942a89e3f2506cfbf25a3a7f0fb8a47cf6bc0e58fd04ffa79a705840dec9552/contract';
import endContract from '../../snapshots/f942a89e3f2506cfbf25a3a7f0fb8a47cf6bc0e58fd04ffa79a705840dec9552/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/fd04fa0751466cfc4b0084c0c1f0ab5e022fda28cf1d8a27928fcaa90ddc25cc/contract';
import startContract from '../../snapshots/fd04fa0751466cfc4b0084c0c1f0ab5e022fda28cf1d8a27928fcaa90ddc25cc/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'site_objects',
        column: col('published_document', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

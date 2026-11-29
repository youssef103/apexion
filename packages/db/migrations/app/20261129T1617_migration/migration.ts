#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/1fafa450f0894f6355e9a7c3ac56c4682fb66bd4dcb4c3c6501394dffed1f927/contract';
import startContract from '../../snapshots/1fafa450f0894f6355e9a7c3ac56c4682fb66bd4dcb4c3c6501394dffed1f927/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/fd04fa0751466cfc4b0084c0c1f0ab5e022fda28cf1d8a27928fcaa90ddc25cc/contract';
import endContract from '../../snapshots/fd04fa0751466cfc4b0084c0c1f0ab5e022fda28cf1d8a27928fcaa90ddc25cc/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'workflow_logs',
        column: col('attempt', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workflow_logs',
        column: col('duration_ms', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

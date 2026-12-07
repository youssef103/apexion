#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/0ac77982657931c71d7be8ab8b2ead9c984c13b4ff6f4997314c96e57a2f1354/contract';
import startContract from '../../snapshots/0ac77982657931c71d7be8ab8b2ead9c984c13b4ff6f4997314c96e57a2f1354/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/ad54a74b48748f094a14a6c47a9500a6552fd64fe62b4a634190df6cfb5a739f/contract';
import endContract from '../../snapshots/ad54a74b48748f094a14a6c47a9500a6552fd64fe62b4a634190df6cfb5a739f/contract.json' with { type: 'json' };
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

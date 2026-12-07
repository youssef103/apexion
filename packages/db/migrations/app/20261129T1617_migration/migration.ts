#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/43873b11a729d2fcdbcb1aed823e62fd271439b36150f3f5ce3a559b3e44b9cf/contract';
import startContract from '../../snapshots/43873b11a729d2fcdbcb1aed823e62fd271439b36150f3f5ce3a559b3e44b9cf/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/fe8305a965fdaf9717ce5087c998ac6b09421f8db4eb1499c40819d555ea6515/contract';
import endContract from '../../snapshots/fe8305a965fdaf9717ce5087c998ac6b09421f8db4eb1499c40819d555ea6515/contract.json' with { type: 'json' };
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

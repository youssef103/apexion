#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/61c9b82d48185c94e2970d4c1e63b5484613429d499dded5f0588c4128c3e041/contract';
import startContract from '../../snapshots/61c9b82d48185c94e2970d4c1e63b5484613429d499dded5f0588c4128c3e041/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/b8cfceee8f23280193e7f884151ec5a2facaeb8929cbd870573f1283080800b8/contract';
import endContract from '../../snapshots/b8cfceee8f23280193e7f884151ec5a2facaeb8929cbd870573f1283080800b8/contract.json' with { type: 'json' };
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

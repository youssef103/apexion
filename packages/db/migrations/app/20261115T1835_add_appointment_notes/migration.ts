#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/25ed92cc8abbbad75246a35e7df740bf5c6ad35de44b522e452c359d1ab1507c/contract';
import endContract from '../../snapshots/25ed92cc8abbbad75246a35e7df740bf5c6ad35de44b522e452c359d1ab1507c/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/aa96fded2a2d765aa1af2573f7b4270694a3a8326741b1f2e77c3e9ced786e90/contract';
import startContract from '../../snapshots/aa96fded2a2d765aa1af2573f7b4270694a3a8326741b1f2e77c3e9ced786e90/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'appointments',
        column: col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

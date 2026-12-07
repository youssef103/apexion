#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/aa96fded2a2d765aa1af2573f7b4270694a3a8326741b1f2e77c3e9ced786e90/contract';
import endContract from '../../snapshots/aa96fded2a2d765aa1af2573f7b4270694a3a8326741b1f2e77c3e9ced786e90/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/3ec448efdde5d92738e88ffc13cd29bed367eb76a9f2de904537741ea757fc9b/contract';
import startContract from '../../snapshots/3ec448efdde5d92738e88ffc13cd29bed367eb76a9f2de904537741ea757fc9b/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'appointments',
        column: col('pending_operation', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'appointments',
        column: col('pending_operation_data', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'appointments',
        constraint: 'appointments_pending_operation_check_d610e2ee',
        expression: "\"pending_operation\" IN ('book', 'reschedule', 'cancel')",
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

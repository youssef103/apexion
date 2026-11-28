#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/53006185a18571fda1b8f0bb03e53f14695cdb93b683224a026ec4e4132a9938/contract';
import endContract from '../../snapshots/53006185a18571fda1b8f0bb03e53f14695cdb93b683224a026ec4e4132a9938/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/c428e8c9c91d9913d5a419f75673e69f70eebbfd60db88bfa20a4d68e47956b4/contract';
import startContract from '../../snapshots/c428e8c9c91d9913d5a419f75673e69f70eebbfd60db88bfa20a4d68e47956b4/contract.json' with { type: 'json' };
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

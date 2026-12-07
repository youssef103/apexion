#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/8b6a28e15ff8793d41c3fe5fd488d074daf6bc196318c2ffa33bad4185bd78db/contract';
import endContract from '../../snapshots/8b6a28e15ff8793d41c3fe5fd488d074daf6bc196318c2ffa33bad4185bd78db/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/d2fb7987b2c2ff7187d85c787d375efa2725590e6ffff324526aa7e05e0c8565/contract';
import startContract from '../../snapshots/d2fb7987b2c2ff7187d85c787d375efa2725590e6ffff324526aa7e05e0c8565/contract.json' with { type: 'json' };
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

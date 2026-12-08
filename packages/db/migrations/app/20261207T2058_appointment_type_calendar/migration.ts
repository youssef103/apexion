#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/265af4276c840e23f14ea31a9187fc1d5428d4b2110a3cf42b2d97d1761f169e/contract';
import startContract from '../../snapshots/265af4276c840e23f14ea31a9187fc1d5428d4b2110a3cf42b2d97d1761f169e/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/6b66cbaba3ee73cce0297bfcdeb5da099589facae870228f910675bf01810af8/contract';
import endContract from '../../snapshots/6b66cbaba3ee73cce0297bfcdeb5da099589facae870228f910675bf01810af8/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'appointment_types',
        column: col('calendar_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspace_calendars',
        column: col('read_only', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

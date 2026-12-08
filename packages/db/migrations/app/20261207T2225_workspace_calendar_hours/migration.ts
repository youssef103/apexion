#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/6b66cbaba3ee73cce0297bfcdeb5da099589facae870228f910675bf01810af8/contract';
import startContract from '../../snapshots/6b66cbaba3ee73cce0297bfcdeb5da099589facae870228f910675bf01810af8/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/8d7c1a0360c0ac1c6a26f8661b340a2e384615ecf4dc0f8f22b27f64e43f4b03/contract';
import endContract from '../../snapshots/8d7c1a0360c0ac1c6a26f8661b340a2e384615ecf4dc0f8f22b27f64e43f4b03/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'workspace_calendars',
        column: col('booking_settings', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

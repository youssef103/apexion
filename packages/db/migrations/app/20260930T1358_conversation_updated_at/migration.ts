#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/14a1d3a8b297ffae7527ef3a46171f197702a9d9978fd8838017beb403e3c742/contract';
import startContract from '../../snapshots/14a1d3a8b297ffae7527ef3a46171f197702a9d9978fd8838017beb403e3c742/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/354253ed9c0bcbecf5547288619ff8ab723e928901a151491972cfb92980204e/contract';
import endContract from '../../snapshots/354253ed9c0bcbecf5547288619ff8ab723e928901a151491972cfb92980204e/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'conversations',
        column: col('updated_at', 'timestamptz', {
          notNull: true,
          default: fn('now()'),
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

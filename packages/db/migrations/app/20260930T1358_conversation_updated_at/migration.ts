#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/8d6969a5c2c07d4fe6acddfe98fbec00e2cc9050ebf3f781b4a1b9a5b8557946/contract';
import startContract from '../../snapshots/8d6969a5c2c07d4fe6acddfe98fbec00e2cc9050ebf3f781b4a1b9a5b8557946/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/330ff03427c1c8109ad6735a0530f8d4a1a24ce7d559313b5ad167b3b086c222/contract';
import endContract from '../../snapshots/330ff03427c1c8109ad6735a0530f8d4a1a24ce7d559313b5ad167b3b086c222/contract.json' with { type: 'json' };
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

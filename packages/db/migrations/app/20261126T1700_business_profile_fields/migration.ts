#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/6573bf88210a0b90e286c48ea3e6483a7a2d4eeb67adb81f0605c327e7fca680/contract';
import endContract from '../../snapshots/6573bf88210a0b90e286c48ea3e6483a7a2d4eeb67adb81f0605c327e7fca680/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/0d32c027978ecec85508d8068ef07b4ac0bb2d03a953f4ca1b410701408a6a1d/contract';
import startContract from '../../snapshots/0d32c027978ecec85508d8068ef07b4ac0bb2d03a953f4ca1b410701408a6a1d/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('branded_domain', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('logo_url', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('platform_language', 'text', {
          notNull: true,
          default: lit('en-US'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('registration_number', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

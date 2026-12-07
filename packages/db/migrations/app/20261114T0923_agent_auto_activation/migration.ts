#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/83d6a25b5bc4b3ed7141fed054c6b5f595e5f6bd9ea30aa7b5b0b739ec106603/contract';
import startContract from '../../snapshots/83d6a25b5bc4b3ed7141fed054c6b5f595e5f6bd9ea30aa7b5b0b739ec106603/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/c94bf9c901ce4aaf566db95a8cf7220b3a189518af637ad9ce59d79cfcf711c7/contract';
import endContract from '../../snapshots/c94bf9c901ce4aaf566db95a8cf7220b3a189518af637ad9ce59d79cfcf711c7/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('agent_auto', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('business_hours', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('owner_active_at', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

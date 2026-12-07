#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/286a3d4817319df4662f26b407cd93c157fccd3326e7b5ec2caefaa64c582372/contract';
import startContract from '../../snapshots/286a3d4817319df4662f26b407cd93c157fccd3326e7b5ec2caefaa64c582372/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/2fed40600255048bf2ed96d308594f82dee763d4852fe5dcd268eccb06279dbb/contract';
import endContract from '../../snapshots/2fed40600255048bf2ed96d308594f82dee763d4852fe5dcd268eccb06279dbb/contract.json' with { type: 'json' };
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

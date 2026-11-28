#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/03f4f16bea0c6e6220b754828f467ea30f33dff5525c05f99a0b88d96b093985/contract';
import startContract from '../../snapshots/03f4f16bea0c6e6220b754828f467ea30f33dff5525c05f99a0b88d96b093985/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/bf067164a3e21440672c0dbb893c85bacb38db9a622d2c926eb5a04edd3602f6/contract';
import endContract from '../../snapshots/bf067164a3e21440672c0dbb893c85bacb38db9a622d2c926eb5a04edd3602f6/contract.json' with { type: 'json' };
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

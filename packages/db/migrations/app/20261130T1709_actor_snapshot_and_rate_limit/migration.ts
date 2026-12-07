#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/d88445953029354df75222d98cd7ed6725f190e07c8b3e77f7dad7416417b9c6/contract';
import endContract from '../../snapshots/d88445953029354df75222d98cd7ed6725f190e07c8b3e77f7dad7416417b9c6/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/77ec34f96d3fc6e138193687bd2d23b85bab5564ef4648b3a19faad8acec3a61/contract';
import startContract from '../../snapshots/77ec34f96d3fc6e138193687bd2d23b85bab5564ef4648b3a19faad8acec3a61/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, primaryKey } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'rate_limit_buckets',
        columns: [
          col('count', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('key', 'character varying(200)', {
            notNull: true,
            codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
          }),
          col('window_start', 'timestamptz', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-temporal@1' },
          }),
        ],
        constraints: [primaryKey(['key'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'crm_audit_events',
        column: col('actor_name', 'character varying(200)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'messages',
        column: col('actor_name', 'character varying(200)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'messages',
        column: col('actor_user_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

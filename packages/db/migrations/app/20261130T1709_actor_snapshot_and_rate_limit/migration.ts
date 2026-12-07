#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/339531364a81137d1bfc5f86b37d390c8951396287a58c0b716464b26dea67f7/contract';
import endContract from '../../snapshots/339531364a81137d1bfc5f86b37d390c8951396287a58c0b716464b26dea67f7/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/2b61a85755721f97f1acaeddff25271068e06fec8397c94ec2552f33a490ff0a/contract';
import startContract from '../../snapshots/2b61a85755721f97f1acaeddff25271068e06fec8397c94ec2552f33a490ff0a/contract.json' with { type: 'json' };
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

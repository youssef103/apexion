#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/9f452477fdd67e3aafab658d71975a8c8c92291b60e9d03dab8a5701823f8686/contract';
import endContract from '../../snapshots/9f452477fdd67e3aafab658d71975a8c8c92291b60e9d03dab8a5701823f8686/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/f942a89e3f2506cfbf25a3a7f0fb8a47cf6bc0e58fd04ffa79a705840dec9552/contract';
import startContract from '../../snapshots/f942a89e3f2506cfbf25a3a7f0fb8a47cf6bc0e58fd04ffa79a705840dec9552/contract.json' with { type: 'json' };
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

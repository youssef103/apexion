#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/9e9590d0ac0422753d16032feacac23a22c0687d855edaff97d22ebb408fbf09/contract';
import startContract from '../../snapshots/9e9590d0ac0422753d16032feacac23a22c0687d855edaff97d22ebb408fbf09/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/aaa4f6199ba3bcf0c365d9d6c35a04db97bb2344774289d4ac6f0d35bae1c19f/contract';
import endContract from '../../snapshots/aaa4f6199ba3bcf0c365d9d6c35a04db97bb2344774289d4ac6f0d35bae1c19f/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, fn, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'marketing_connector_credentials',
        column: col('email_field_mappings', 'jsonb', {
          notNull: true,
          default: fn("'{}'::jsonb"),
          codecRef: { codecId: 'pg/jsonb@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_email_campaigns',
        column: col('audience_cleanup_state', 'character varying(20)', {
          notNull: true,
          default: lit('none'),
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_email_campaigns',
        column: col('provider_audience_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_email_campaigns',
        column: col('provider_audience_kind', 'character varying(20)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 20 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'marketing_email_campaigns',
        column: col('provider_send_attempt_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

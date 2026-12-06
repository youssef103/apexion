#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/3a462ceaa12b55b17187c90dbfd6cb7696647d1ffd51f6d02d3fe96b7d582ecb/contract';
import startContract from '../../snapshots/3a462ceaa12b55b17187c90dbfd6cb7696647d1ffd51f6d02d3fe96b7d582ecb/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/f759c4d3e90f4a225d68682f7b9b51b6405e6f8bd03a44f18eb7610bca2a37a4/contract';
import endContract from '../../snapshots/f759c4d3e90f4a225d68682f7b9b51b6405e6f8bd03a44f18eb7610bca2a37a4/contract.json' with { type: 'json' };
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

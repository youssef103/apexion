#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/c4800daf44db079fb9b30a6da553338bb2a13a38ff589ec37d663f69de85eef1/contract';
import startContract from '../../snapshots/c4800daf44db079fb9b30a6da553338bb2a13a38ff589ec37d663f69de85eef1/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/6bd6222f4dbda13424a1eaa797d7165ff93cfdc728c3eebc1b744fad5c2da2d2/contract';
import endContract from '../../snapshots/6bd6222f4dbda13424a1eaa797d7165ff93cfdc728c3eebc1b744fad5c2da2d2/contract.json' with { type: 'json' };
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

#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/7b7dfb8e603c6d1cbcc4d8b44cecf974c6502faaf1ef0eec25dc1394d867cdf6/contract';
import startContract from '../../snapshots/7b7dfb8e603c6d1cbcc4d8b44cecf974c6502faaf1ef0eec25dc1394d867cdf6/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/a803a3eb9c8afb131031425298e142a521b07a293ef0e37ccb4c68695ff1f334/contract';
import endContract from '../../snapshots/a803a3eb9c8afb131031425298e142a521b07a293ef0e37ccb4c68695ff1f334/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'messages',
        column: col('body_html', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'messages',
        column: col('email_bcc', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'messages',
        column: col('email_cc', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'messages',
        column: col('email_from_name', 'character varying(200)', {
          codecRef: { codecId: 'sql/varchar@1', typeParams: { length: 200 } },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

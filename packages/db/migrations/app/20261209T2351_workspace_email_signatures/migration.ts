#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/cdcfdf20c1271ed401294305170e91c518b6f2caa771194111856ac2dd2ecf74/contract';
import endContract from '../../snapshots/cdcfdf20c1271ed401294305170e91c518b6f2caa771194111856ac2dd2ecf74/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/d73af7a0bb1feeaac476a4b4df9ccd37a208e0c8730e1a7e89d1be3b41620633/contract';
import startContract from '../../snapshots/d73af7a0bb1feeaac476a4b4df9ccd37a208e0c8730e1a7e89d1be3b41620633/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('email_signatures', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

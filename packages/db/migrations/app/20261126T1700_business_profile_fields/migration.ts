#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/bf18e66de8c1a52d31d2133f78ac8baa38b19dfd6f03f09a2e33dda8a174c606/contract';
import endContract from '../../snapshots/bf18e66de8c1a52d31d2133f78ac8baa38b19dfd6f03f09a2e33dda8a174c606/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/ccac6979593693e09aa053613681ec43ee7a8150d16afe06ff16631126c21219/contract';
import startContract from '../../snapshots/ccac6979593693e09aa053613681ec43ee7a8150d16afe06ff16631126c21219/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('branded_domain', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('logo_url', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('platform_language', 'text', {
          notNull: true,
          default: lit('en-US'),
          codecRef: { codecId: 'pg/text@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workspaces',
        column: col('registration_number', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

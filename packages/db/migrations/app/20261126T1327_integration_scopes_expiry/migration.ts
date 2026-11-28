#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/83bb2bf19f1c28f7acfb7663dad73a3d3182fce5c18717fba8734dab18b8380e/contract';
import startContract from '../../snapshots/83bb2bf19f1c28f7acfb7663dad73a3d3182fce5c18717fba8734dab18b8380e/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/ccac6979593693e09aa053613681ec43ee7a8150d16afe06ff16631126c21219/contract';
import endContract from '../../snapshots/ccac6979593693e09aa053613681ec43ee7a8150d16afe06ff16631126c21219/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'private_integrations',
        column: col('expires_at', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'private_integrations',
        column: col('scopes', 'text[]', {
          notNull: true,
          default: lit([]),
          codecRef: { codecId: 'pg/text@1', many: true },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'private_integrations',
        column: col('token_preview', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'private_integrations',
        constraint: 'private_integrations_scopes_elem_not_null_de6fcc8e',
        expression: 'array_position("scopes", NULL) IS NULL',
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

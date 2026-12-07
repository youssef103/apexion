#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/55e765f7614d44e4605928980f8c3121522387b6ccbbd8251cff5f69f259233d/contract';
import startContract from '../../snapshots/55e765f7614d44e4605928980f8c3121522387b6ccbbd8251cff5f69f259233d/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/91f0f3d72bd54a8bd085203978d9791a20f5134d19ba9f41d8eb5a372305d420/contract';
import endContract from '../../snapshots/91f0f3d72bd54a8bd085203978d9791a20f5134d19ba9f41d8eb5a372305d420/contract.json' with { type: 'json' };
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

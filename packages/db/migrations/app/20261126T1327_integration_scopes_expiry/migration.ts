#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/a4c03d4a61e84dc7bf7ae59024ed65540a4bc356e40da0429f34baf52d22024a/contract';
import startContract from '../../snapshots/a4c03d4a61e84dc7bf7ae59024ed65540a4bc356e40da0429f34baf52d22024a/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/0d32c027978ecec85508d8068ef07b4ac0bb2d03a953f4ca1b410701408a6a1d/contract';
import endContract from '../../snapshots/0d32c027978ecec85508d8068ef07b4ac0bb2d03a953f4ca1b410701408a6a1d/contract.json' with { type: 'json' };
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

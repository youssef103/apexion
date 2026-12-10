#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/4366f9209924c019b70d1db86b29c666b7e692933bcd7483d73da98a3ce905ee/contract';
import startContract from '../../snapshots/4366f9209924c019b70d1db86b29c666b7e692933bcd7483d73da98a3ce905ee/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/d73af7a0bb1feeaac476a4b4df9ccd37a208e0c8730e1a7e89d1be3b41620633/contract';
import endContract from '../../snapshots/d73af7a0bb1feeaac476a4b4df9ccd37a208e0c8730e1a7e89d1be3b41620633/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('disabled_social_platforms', 'text[]', {
          notNull: true,
          default: lit([]),
          codecRef: { codecId: 'pg/text@1', many: true },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'workspace_features',
        constraint: 'workspace_features_disabled_social_platforms_elem_not__bce266b0',
        expression: sql`array_position("disabled_social_platforms", NULL) IS NULL`,
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

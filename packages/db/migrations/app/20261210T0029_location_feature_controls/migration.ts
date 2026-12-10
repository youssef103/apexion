#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/b18cd4d32467d7da36a74a91b9d9b93e60d527e6eb3546cc1c0ccf0fafeec7ef/contract';
import endContract from '../../snapshots/b18cd4d32467d7da36a74a91b9d9b93e60d527e6eb3546cc1c0ccf0fafeec7ef/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/cdcfdf20c1271ed401294305170e91c518b6f2caa771194111856ac2dd2ecf74/contract';
import startContract from '../../snapshots/cdcfdf20c1271ed401294305170e91c518b6f2caa771194111856ac2dd2ecf74/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'workspace_features',
        column: col('disabled_location_features', 'text[]', {
          notNull: true,
          default: lit([]),
          codecRef: { codecId: 'pg/text@1', many: true },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'workspace_features',
        constraint: 'workspace_features_disabled_location_features_elem_not_15abf5fa',
        expression: sql`array_position("disabled_location_features", NULL) IS NULL`,
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

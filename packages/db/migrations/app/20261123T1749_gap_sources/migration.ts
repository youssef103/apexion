#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/c5a221455328cafba5eec1f5608e618e25194b82bf5ce985a008eb5d5749f2c8/contract';
import startContract from '../../snapshots/c5a221455328cafba5eec1f5608e618e25194b82bf5ce985a008eb5d5749f2c8/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/ecf5cb8ad309a1dee0a6d987c8dca5b24c0b341944e7ca83321c7c40fbd012c6/contract';
import endContract from '../../snapshots/ecf5cb8ad309a1dee0a6d987c8dca5b24c0b341944e7ca83321c7c40fbd012c6/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'knowledge_gaps',
        column: col('source_ids', 'uuid[]', {
          notNull: true,
          default: lit([]),
          codecRef: { codecId: 'pg/uuid@1', many: true },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'knowledge_gaps',
        constraint: 'knowledge_gaps_source_ids_elem_not_null_d911fb98',
        expression: 'array_position("source_ids", NULL) IS NULL',
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

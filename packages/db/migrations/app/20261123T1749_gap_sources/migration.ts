#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/65b71922cdffc5595bbc722d5d0c3c5d6aa8121260275f74a72b5581a4c02c11/contract';
import startContract from '../../snapshots/65b71922cdffc5595bbc722d5d0c3c5d6aa8121260275f74a72b5581a4c02c11/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/6cd61573044e2c6e4bea0212a5cb16bccdb2025cbd1312d7cba6a371929a49f7/contract';
import endContract from '../../snapshots/6cd61573044e2c6e4bea0212a5cb16bccdb2025cbd1312d7cba6a371929a49f7/contract.json' with { type: 'json' };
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

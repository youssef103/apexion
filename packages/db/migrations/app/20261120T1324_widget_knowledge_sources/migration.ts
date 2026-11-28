#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/138fa5701e444c5448f8794d4793df330523e816100fc7f707341ba85645727f/contract';
import endContract from '../../snapshots/138fa5701e444c5448f8794d4793df330523e816100fc7f707341ba85645727f/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/ba7877a3b7c0ff5dbf992d87655f643e349de52329e3c3c8a1da66defa62d5d3/contract';
import startContract from '../../snapshots/ba7877a3b7c0ff5dbf992d87655f643e349de52329e3c3c8a1da66defa62d5d3/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'widgets',
        column: col('knowledge_source_ids', 'uuid[]', {
          notNull: true,
          default: lit([]),
          codecRef: { codecId: 'pg/uuid@1', many: true },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'widgets',
        constraint: 'widgets_knowledge_source_ids_elem_not_null_3a1bc054',
        expression: 'array_position("knowledge_source_ids", NULL) IS NULL',
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

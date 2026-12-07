#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/f9c455acffa32eb46ab945971d0478fde350ad23607743f72c598901321b211c/contract';
import endContract from '../../snapshots/f9c455acffa32eb46ab945971d0478fde350ad23607743f72c598901321b211c/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/898ca0eaa75801f2619820197a4a9c568a3619aaa0b62c57e73fee2a1f551395/contract';
import startContract from '../../snapshots/898ca0eaa75801f2619820197a4a9c568a3619aaa0b62c57e73fee2a1f551395/contract.json' with { type: 'json' };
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

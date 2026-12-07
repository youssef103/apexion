#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/181ebe82fd0976fcaf8eda11043b035f955180b8c15566d63281e0859e5574ad/contract';
import endContract from '../../snapshots/181ebe82fd0976fcaf8eda11043b035f955180b8c15566d63281e0859e5574ad/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/fe037a5380b12b6e3704a9e977b4cc8922ef2b1aaf2fb1918112c3044af93fae/contract';
import startContract from '../../snapshots/fe037a5380b12b6e3704a9e977b4cc8922ef2b1aaf2fb1918112c3044af93fae/contract.json' with { type: 'json' };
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

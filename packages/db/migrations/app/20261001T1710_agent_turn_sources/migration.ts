#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/6d98853a75d54e7798ddcf43cfb7f35313387283e44b5c214428efb62dc3093d/contract';
import startContract from '../../snapshots/6d98853a75d54e7798ddcf43cfb7f35313387283e44b5c214428efb62dc3093d/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/4daac44aef471009960c19a34b1f949a247ae068c49a96b1280f4f1ee58e7ffd/contract';
import endContract from '../../snapshots/4daac44aef471009960c19a34b1f949a247ae068c49a96b1280f4f1ee58e7ffd/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'agent_turns',
        column: col('source_ids', 'uuid[]', {
          notNull: true,
          default: lit([]),
          codecRef: { codecId: 'pg/uuid@1', many: true },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'agent_turns',
        constraint: 'agent_turns_source_ids_elem_not_null_d911fb98',
        expression: 'array_position("source_ids", NULL) IS NULL',
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

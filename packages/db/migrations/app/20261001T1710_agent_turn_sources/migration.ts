#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/2199b7fd7632de2834575b95bf74359484c0d131a488249c79ff6fed8741c3bc/contract';
import startContract from '../../snapshots/2199b7fd7632de2834575b95bf74359484c0d131a488249c79ff6fed8741c3bc/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/e8faf26bb6010edc746908fa69e0a41548b1f67f45ed9640a21f079673cfdfb1/contract';
import endContract from '../../snapshots/e8faf26bb6010edc746908fa69e0a41548b1f67f45ed9640a21f079673cfdfb1/contract.json' with { type: 'json' };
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

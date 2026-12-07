#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/b5c8df47d13eb69724cfe756a2f0b30cc7413655604d5f8914161810ed34ed61/contract';
import endContract from '../../snapshots/b5c8df47d13eb69724cfe756a2f0b30cc7413655604d5f8914161810ed34ed61/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/a5902f8ef88cb9a2133fe4ac1a7b28ca9b73333ec4e18a78b524d42ee61227c1/contract';
import startContract from '../../snapshots/a5902f8ef88cb9a2133fe4ac1a7b28ca9b73333ec4e18a78b524d42ee61227c1/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'messages',
        constraint: 'messages_author_check_8d9bb6ef',
      }),
      this.addColumn({
        schema: 'public',
        table: 'messages',
        column: col('internal', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'messages',
        constraint: 'messages_author_check_6113071e',
        expression: "\"author\" IN ('visitor', 'agent', 'member', 'internal', 'system')",
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/d9e3c54392217d2607deca6e59049495121ca7da6ed26dfc9bb4be5fc2e96072/contract';
import endContract from '../../snapshots/d9e3c54392217d2607deca6e59049495121ca7da6ed26dfc9bb4be5fc2e96072/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/f8dfad9987101cc17d241ca2570dae7f65b8f9b7bda45cbdf7cd704eca75b3df/contract';
import startContract from '../../snapshots/f8dfad9987101cc17d241ca2570dae7f65b8f9b7bda45cbdf7cd704eca75b3df/contract.json' with { type: 'json' };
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

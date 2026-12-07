#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/b6372849de0e6f872f7c0b155608c0b0f516b6cab4851d7e1848c40e20e053ca/contract';
import endContract from '../../snapshots/b6372849de0e6f872f7c0b155608c0b0f516b6cab4851d7e1848c40e20e053ca/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/907747f529b36dd440a2abca45c250a425960d69b1543c395bba7b42ae4530e5/contract';
import startContract from '../../snapshots/907747f529b36dd440a2abca45c250a425960d69b1543c395bba7b42ae4530e5/contract.json' with { type: 'json' };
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

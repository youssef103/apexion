#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/8d7e8b0624afbe67a16f621f4c398a8335586dffb40b3c170a2349c1310aaf63/contract';
import endContract from '../../snapshots/8d7e8b0624afbe67a16f621f4c398a8335586dffb40b3c170a2349c1310aaf63/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/b759717b02b8c792c5847b3548a557441861ec4a6ba83f65a527fd9c1ec8adc5/contract';
import startContract from '../../snapshots/b759717b02b8c792c5847b3548a557441861ec4a6ba83f65a527fd9c1ec8adc5/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'workspaces',
        constraint: 'workspaces_color_check_5299eb4e',
      }),
      this.setDefault({
        schema: 'public',
        table: 'workspaces',
        column: 'color',
        defaultSql: "DEFAULT '#2563eb'",
        operationClass: 'widening',
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

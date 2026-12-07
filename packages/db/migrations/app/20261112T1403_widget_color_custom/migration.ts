#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/4188904b603e7e0ac88d519a6472f549198da86e60a61fecc15c61d48abb2bad/contract';
import endContract from '../../snapshots/4188904b603e7e0ac88d519a6472f549198da86e60a61fecc15c61d48abb2bad/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/e8faf26bb6010edc746908fa69e0a41548b1f67f45ed9640a21f079673cfdfb1/contract';
import startContract from '../../snapshots/e8faf26bb6010edc746908fa69e0a41548b1f67f45ed9640a21f079673cfdfb1/contract.json' with { type: 'json' };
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

#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/1a9bdae9a2024d3fad9fcdcd75fd8436e7e119395e39c1c9be29a4b631e586e2/contract';
import endContract from '../../snapshots/1a9bdae9a2024d3fad9fcdcd75fd8436e7e119395e39c1c9be29a4b631e586e2/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/4daac44aef471009960c19a34b1f949a247ae068c49a96b1280f4f1ee58e7ffd/contract';
import startContract from '../../snapshots/4daac44aef471009960c19a34b1f949a247ae068c49a96b1280f4f1ee58e7ffd/contract.json' with { type: 'json' };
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

#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/3e03006373c20e206cfc66fd79b70ecaa6f1cda2e82f8ea8a053280de684ce13/contract';
import endContract from '../../snapshots/3e03006373c20e206cfc66fd79b70ecaa6f1cda2e82f8ea8a053280de684ce13/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/470fb8a510e444d89a9fd72176a0043790167bc3d8b2bb17860f996bee0777a6/contract';
import startContract from '../../snapshots/470fb8a510e444d89a9fd72176a0043790167bc3d8b2bb17860f996bee0777a6/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'agent_configs',
        constraint: 'agent_configs_reasoning_effort_check_a9a4ae67',
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

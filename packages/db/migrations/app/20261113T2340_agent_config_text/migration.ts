#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/03db361d4b6c1c5aeb4b5fb1ba8068b06d8a32b0c5fb5bfd5f9b5a5bf6464478/contract';
import endContract from '../../snapshots/03db361d4b6c1c5aeb4b5fb1ba8068b06d8a32b0c5fb5bfd5f9b5a5bf6464478/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/03bf89089bfed558236e5fe0435171138a9627b6ac8ad359c05622cc0767a0c9/contract';
import startContract from '../../snapshots/03bf89089bfed558236e5fe0435171138a9627b6ac8ad359c05622cc0767a0c9/contract.json' with { type: 'json' };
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

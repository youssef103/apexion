#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/fc62fc8b2d822d87a4cd171fe99be4bc38a124a9153d13d3e3dfe80c6e51b098/contract';
import endContract from '../../snapshots/fc62fc8b2d822d87a4cd171fe99be4bc38a124a9153d13d3e3dfe80c6e51b098/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/24ee0b44444b27b296be537fc758cc9ce365d58d8d4e375272058e44c5a955e2/contract';
import startContract from '../../snapshots/24ee0b44444b27b296be537fc758cc9ce365d58d8d4e375272058e44c5a955e2/contract.json' with { type: 'json' };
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

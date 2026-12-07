#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/fc62fc8b2d822d87a4cd171fe99be4bc38a124a9153d13d3e3dfe80c6e51b098/contract';
import startContract from '../../snapshots/fc62fc8b2d822d87a4cd171fe99be4bc38a124a9153d13d3e3dfe80c6e51b098/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/b206a40f844524587866a9cb517f4a34367944ed94a64c1cae5d59399b95f255/contract';
import endContract from '../../snapshots/b206a40f844524587866a9cb517f4a34367944ed94a64c1cae5d59399b95f255/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'agent_configs',
        constraint: 'agent_configs_provider_check_bd0f9e2d',
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'agent_configs',
        constraint: 'agent_configs_provider_check_e4b82b4a',
        expression: "\"provider\" IN ('neon', 'openai', 'custom')",
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

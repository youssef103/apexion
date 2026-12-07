#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/03db361d4b6c1c5aeb4b5fb1ba8068b06d8a32b0c5fb5bfd5f9b5a5bf6464478/contract';
import startContract from '../../snapshots/03db361d4b6c1c5aeb4b5fb1ba8068b06d8a32b0c5fb5bfd5f9b5a5bf6464478/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/e9922099bf74d519fb3c2e817f7aa3c8bb5267330e6059513b0494b285e16b68/contract';
import endContract from '../../snapshots/e9922099bf74d519fb3c2e817f7aa3c8bb5267330e6059513b0494b285e16b68/contract.json' with { type: 'json' };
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

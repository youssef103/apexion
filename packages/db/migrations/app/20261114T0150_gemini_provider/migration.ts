#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/0240d76340ca484355421de5162215943656023699c53e70bf420a05cce84e0b/contract';
import startContract from '../../snapshots/0240d76340ca484355421de5162215943656023699c53e70bf420a05cce84e0b/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/9a08607911441c1acc332d2d99d192bc731f58d8d181a94c9a1829725638aa04/contract';
import endContract from '../../snapshots/9a08607911441c1acc332d2d99d192bc731f58d8d181a94c9a1829725638aa04/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropCheckConstraint({
        schema: 'public',
        table: 'agent_configs',
        constraint: 'agent_configs_provider_check_e4b82b4a',
      }),
      this.dropCheckConstraint({
        schema: 'public',
        table: 'agent_providers',
        constraint: 'agent_providers_provider_check_e4b82b4a',
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'agent_configs',
        constraint: 'agent_configs_provider_check_2f026dbc',
        expression: "\"provider\" IN ('neon', 'openai', 'gemini', 'custom')",
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'agent_providers',
        constraint: 'agent_providers_provider_check_2f026dbc',
        expression: "\"provider\" IN ('neon', 'openai', 'gemini', 'custom')",
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

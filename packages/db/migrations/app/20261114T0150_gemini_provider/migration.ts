#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/244e0f3b83fd39e20b8a44f0e5383498bfd03cdc1d3f85e4390b78293821d48b/contract';
import startContract from '../../snapshots/244e0f3b83fd39e20b8a44f0e5383498bfd03cdc1d3f85e4390b78293821d48b/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/4a686118f93bf5ac2447ad46a7597767b1e5545c33b527abfe258f12a47e8cba/contract';
import endContract from '../../snapshots/4a686118f93bf5ac2447ad46a7597767b1e5545c33b527abfe258f12a47e8cba/contract.json' with { type: 'json' };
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

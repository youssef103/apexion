#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/062f751948cf208b3ef4359cf82c13369e6c66fedea0b4785903fd183db090e9/contract';
import startContract from '../../snapshots/062f751948cf208b3ef4359cf82c13369e6c66fedea0b4785903fd183db090e9/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/a88a3c414bdc3877939fc45bade8b587334e9033fe12ebeb80f02f52463a6f76/contract';
import endContract from '../../snapshots/a88a3c414bdc3877939fc45bade8b587334e9033fe12ebeb80f02f52463a6f76/contract.json' with { type: 'json' };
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

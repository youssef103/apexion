#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/3e03006373c20e206cfc66fd79b70ecaa6f1cda2e82f8ea8a053280de684ce13/contract';
import startContract from '../../snapshots/3e03006373c20e206cfc66fd79b70ecaa6f1cda2e82f8ea8a053280de684ce13/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/cec04a9dc78c5e2f7212a2ba16dc491a57c5c32f1f13a0cc26bdecab0498ee6a/contract';
import endContract from '../../snapshots/cec04a9dc78c5e2f7212a2ba16dc491a57c5c32f1f13a0cc26bdecab0498ee6a/contract.json' with { type: 'json' };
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

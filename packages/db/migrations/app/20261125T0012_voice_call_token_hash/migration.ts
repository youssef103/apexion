#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/4f4126f852c551ffb5e98e65a2adba31469632de6d5f389f5930885fc5fa6d7b/contract';
import endContract from '../../snapshots/4f4126f852c551ffb5e98e65a2adba31469632de6d5f389f5930885fc5fa6d7b/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/05fc6bf5fcdb2bf457d76f7ba3e49089516a79ad99f93d873212ba8d6c5fa491/contract';
import startContract from '../../snapshots/05fc6bf5fcdb2bf457d76f7ba3e49089516a79ad99f93d873212ba8d6c5fa491/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'voice_calls',
        column: col('token_hash', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

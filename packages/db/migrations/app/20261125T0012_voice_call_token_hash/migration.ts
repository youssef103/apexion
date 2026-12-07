#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/ce551838e33820b66dfd881a5f259d918f58487bbcddac7454f39f1f9c79c3f3/contract';
import endContract from '../../snapshots/ce551838e33820b66dfd881a5f259d918f58487bbcddac7454f39f1f9c79c3f3/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/2f1c99f232e8db3a1b826cb571da2bbf4edc0a3a358b97c54fff247580de861e/contract';
import startContract from '../../snapshots/2f1c99f232e8db3a1b826cb571da2bbf4edc0a3a358b97c54fff247580de861e/contract.json' with { type: 'json' };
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

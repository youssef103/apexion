#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/7bf763fae6be8fac7b0b6bcc2c7bbc6e26ff23da8fce08bde0d7bd2563dd8c61/contract';
import endContract from '../../snapshots/7bf763fae6be8fac7b0b6bcc2c7bbc6e26ff23da8fce08bde0d7bd2563dd8c61/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/8b6a28e15ff8793d41c3fe5fd488d074daf6bc196318c2ffa33bad4185bd78db/contract';
import startContract from '../../snapshots/8b6a28e15ff8793d41c3fe5fd488d074daf6bc196318c2ffa33bad4185bd78db/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'appointments',
        column: col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

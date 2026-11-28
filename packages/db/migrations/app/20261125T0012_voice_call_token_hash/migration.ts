#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/aff466c81d416ae1eb4037f7799f9743507383ae95c5bda15ca017839720c5c3/contract';
import endContract from '../../snapshots/aff466c81d416ae1eb4037f7799f9743507383ae95c5bda15ca017839720c5c3/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/febf7f41bf23ec9850969674e71d60f6e017709df76de0248c7ea6646f2c3f1a/contract';
import startContract from '../../snapshots/febf7f41bf23ec9850969674e71d60f6e017709df76de0248c7ea6646f2c3f1a/contract.json' with { type: 'json' };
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

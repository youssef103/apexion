#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/b229e466e1e98839162a06ba13be73c5f103eb67a92751b7165b52f210356372/contract';
import startContract from '../../snapshots/b229e466e1e98839162a06ba13be73c5f103eb67a92751b7165b52f210356372/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/febf7f41bf23ec9850969674e71d60f6e017709df76de0248c7ea6646f2c3f1a/contract';
import endContract from '../../snapshots/febf7f41bf23ec9850969674e71d60f6e017709df76de0248c7ea6646f2c3f1a/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'voice_calls',
        column: col('summary', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'voice_calls',
        column: col('translated_transcript', 'text[]', {
          notNull: true,
          default: lit([]),
          codecRef: { codecId: 'pg/text@1', many: true },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'voice_calls',
        constraint: 'voice_calls_translated_transcript_elem_not_null_66a66bdd',
        expression: 'array_position("translated_transcript", NULL) IS NULL',
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

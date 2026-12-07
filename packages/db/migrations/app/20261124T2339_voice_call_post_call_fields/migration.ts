#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/783d66da6c586a75f82e7416536d2d6ba707012d91beeffbbc4b8ba693e35967/contract';
import startContract from '../../snapshots/783d66da6c586a75f82e7416536d2d6ba707012d91beeffbbc4b8ba693e35967/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/05fc6bf5fcdb2bf457d76f7ba3e49089516a79ad99f93d873212ba8d6c5fa491/contract';
import endContract from '../../snapshots/05fc6bf5fcdb2bf457d76f7ba3e49089516a79ad99f93d873212ba8d6c5fa491/contract.json' with { type: 'json' };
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

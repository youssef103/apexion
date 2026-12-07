#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/8553a3d7d030850c72bc9586c904c54d7bf44a7fcb71529bffd61c4c5fe4cc8c/contract';
import startContract from '../../snapshots/8553a3d7d030850c72bc9586c904c54d7bf44a7fcb71529bffd61c4c5fe4cc8c/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/2f1c99f232e8db3a1b826cb571da2bbf4edc0a3a358b97c54fff247580de861e/contract';
import endContract from '../../snapshots/2f1c99f232e8db3a1b826cb571da2bbf4edc0a3a358b97c54fff247580de861e/contract.json' with { type: 'json' };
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

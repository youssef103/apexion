#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/0db120dcd146344c241b0bc72a8b1b16e8ae7ff601922b1c8854fde52a82528b/contract';
import startContract from '../../snapshots/0db120dcd146344c241b0bc72a8b1b16e8ae7ff601922b1c8854fde52a82528b/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/4366f9209924c019b70d1db86b29c666b7e692933bcd7483d73da98a3ce905ee/contract';
import endContract from '../../snapshots/4366f9209924c019b70d1db86b29c666b7e692933bcd7483d73da98a3ce905ee/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'mailboxes',
        column: col('removed_at', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

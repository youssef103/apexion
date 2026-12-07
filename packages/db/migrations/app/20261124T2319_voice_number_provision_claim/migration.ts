#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/b71b1e83ae836520ccc3dccf994c896a9b323d88d03c4322e791136ef803ab61/contract';
import startContract from '../../snapshots/b71b1e83ae836520ccc3dccf994c896a9b323d88d03c4322e791136ef803ab61/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/783d66da6c586a75f82e7416536d2d6ba707012d91beeffbbc4b8ba693e35967/contract';
import endContract from '../../snapshots/783d66da6c586a75f82e7416536d2d6ba707012d91beeffbbc4b8ba693e35967/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'voice_phone_numbers',
        column: col('provision_key', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'voice_phone_numbers',
        constraint: 'voice_phone_numbers_provision_key_key',
        columns: ['provision_key'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

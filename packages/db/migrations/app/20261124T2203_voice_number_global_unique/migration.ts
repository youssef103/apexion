#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/094dfa2db3dbdc27cff3cd837a29c10d209f35415a391076d397f5af58e5b3b7/contract';
import endContract from '../../snapshots/094dfa2db3dbdc27cff3cd837a29c10d209f35415a391076d397f5af58e5b3b7/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/577e24c9b7507f15bb8cd0be40c27c5f3475e38c15322c82e4f924c734888b10/contract';
import startContract from '../../snapshots/577e24c9b7507f15bb8cd0be40c27c5f3475e38c15322c82e4f924c734888b10/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addUnique({
        schema: 'public',
        table: 'voice_phone_numbers',
        constraint: 'voice_phone_numbers_number_key',
        columns: ['number'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/2ccc92f03786f34e876f6e3b2e5f37a205d365ff64fa3f57ac8a6a76ead944b9/contract';
import endContract from '../../snapshots/2ccc92f03786f34e876f6e3b2e5f37a205d365ff64fa3f57ac8a6a76ead944b9/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/d0fa50cfd4957d32e9a2e89126989679e395214a70dd38195826561356a31414/contract';
import startContract from '../../snapshots/d0fa50cfd4957d32e9a2e89126989679e395214a70dd38195826561356a31414/contract.json' with { type: 'json' };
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

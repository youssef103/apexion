#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/b71b1e83ae836520ccc3dccf994c896a9b323d88d03c4322e791136ef803ab61/contract';
import endContract from '../../snapshots/b71b1e83ae836520ccc3dccf994c896a9b323d88d03c4322e791136ef803ab61/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/8b3f08eb6e079101e2f50ce378940e956a7fba2c286d3a54791c50e693e1c58e/contract';
import startContract from '../../snapshots/8b3f08eb6e079101e2f50ce378940e956a7fba2c286d3a54791c50e693e1c58e/contract.json' with { type: 'json' };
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

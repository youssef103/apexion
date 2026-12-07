#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/2ccc92f03786f34e876f6e3b2e5f37a205d365ff64fa3f57ac8a6a76ead944b9/contract';
import startContract from '../../snapshots/2ccc92f03786f34e876f6e3b2e5f37a205d365ff64fa3f57ac8a6a76ead944b9/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/8553a3d7d030850c72bc9586c904c54d7bf44a7fcb71529bffd61c4c5fe4cc8c/contract';
import endContract from '../../snapshots/8553a3d7d030850c72bc9586c904c54d7bf44a7fcb71529bffd61c4c5fe4cc8c/contract.json' with { type: 'json' };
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

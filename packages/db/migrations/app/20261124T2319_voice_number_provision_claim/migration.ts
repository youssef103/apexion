#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/094dfa2db3dbdc27cff3cd837a29c10d209f35415a391076d397f5af58e5b3b7/contract';
import startContract from '../../snapshots/094dfa2db3dbdc27cff3cd837a29c10d209f35415a391076d397f5af58e5b3b7/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/b229e466e1e98839162a06ba13be73c5f103eb67a92751b7165b52f210356372/contract';
import endContract from '../../snapshots/b229e466e1e98839162a06ba13be73c5f103eb67a92751b7165b52f210356372/contract.json' with { type: 'json' };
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

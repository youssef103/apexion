#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/a462fb4a120b4e11bca806cb76a010484eb50b70772fdeb9765e3ff6fcef5683/contract';
import startContract from '../../snapshots/a462fb4a120b4e11bca806cb76a010484eb50b70772fdeb9765e3ff6fcef5683/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/cec5de61ba1c4913fe25e56ea4538a3223ab8dc6db2d05e68eaca1891a73e369/contract';
import endContract from '../../snapshots/cec5de61ba1c4913fe25e56ea4538a3223ab8dc6db2d05e68eaca1891a73e369/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'channel_accounts',
        column: col('warning', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

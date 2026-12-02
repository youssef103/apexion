#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/2f96cc3ff5d7735d2b130a5ac470be3426c3e278889eea30788162a8ad80b003/contract';
import startContract from '../../snapshots/2f96cc3ff5d7735d2b130a5ac470be3426c3e278889eea30788162a8ad80b003/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/c80eb0a72dffc8fad0cc0b5ed04f8bf689f002324d2526f34edb0105d8e59be5/contract';
import endContract from '../../snapshots/c80eb0a72dffc8fad0cc0b5ed04f8bf689f002324d2526f34edb0105d8e59be5/contract.json' with { type: 'json' };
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

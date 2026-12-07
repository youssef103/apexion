#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/13c1504f3df5be057c0cb11016dbe9a99dd5f49cc58d0b1da9d5637a0a0102ea/contract';
import startContract from '../../snapshots/13c1504f3df5be057c0cb11016dbe9a99dd5f49cc58d0b1da9d5637a0a0102ea/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/5e1b3d4248a431418c770c7656eac4c20720d73b258d9c20d8660d3b30144d52/contract';
import endContract from '../../snapshots/5e1b3d4248a431418c770c7656eac4c20720d73b258d9c20d8660d3b30144d52/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropIndex({
        schema: 'public',
        table: 'channel_accounts',
        index: 'channel_accounts_channel_identifier_idx_7010dbf7',
      }),
      this.createIndex({
        schema: 'public',
        table: 'conversations',
        index: 'conversations_visitor_id_idx_f711bdfd',
        columns: ['visitor_id'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

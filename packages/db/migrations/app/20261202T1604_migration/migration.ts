#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/dc01b5099b490f245c09c3efd7937eb130d1fbc46b9641e9a6a225f57cb09af2/contract';
import startContract from '../../snapshots/dc01b5099b490f245c09c3efd7937eb130d1fbc46b9641e9a6a225f57cb09af2/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/23644489881f8adb97a43b9e79488ddef3241183ead070196d606e71e7d75a41/contract';
import endContract from '../../snapshots/23644489881f8adb97a43b9e79488ddef3241183ead070196d606e71e7d75a41/contract.json' with { type: 'json' };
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

#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/9b21bd092a4c11792e810033c3707a8eaee30f673c4e2c685893b5dc5eed20e8/contract';
import startContract from '../../snapshots/9b21bd092a4c11792e810033c3707a8eaee30f673c4e2c685893b5dc5eed20e8/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/171daf611e3fe6f2ad1b75e3ed6caf99e167e4fc07db0eacab1a39014b6c2bf8/contract';
import endContract from '../../snapshots/171daf611e3fe6f2ad1b75e3ed6caf99e167e4fc07db0eacab1a39014b6c2bf8/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'workflows',
        column: col('created_by_user_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

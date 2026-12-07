#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/b57944ad1289d5ab483d674a4ff18a51cd0a14cf5413efac33ee399da06d6638/contract';
import startContract from '../../snapshots/b57944ad1289d5ab483d674a4ff18a51cd0a14cf5413efac33ee399da06d6638/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/45c26821fc6bab942d7a376b2cd3716d60f7217e8dba8792192c50f94cc82a66/contract';
import endContract from '../../snapshots/45c26821fc6bab942d7a376b2cd3716d60f7217e8dba8792192c50f94cc82a66/contract.json' with { type: 'json' };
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

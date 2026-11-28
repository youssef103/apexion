#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/b9bcb1c8f2ee16fcbdf6b6b351447d80d673ee0e2d87d51e02c7f59ec349be36/contract';
import startContract from '../../snapshots/b9bcb1c8f2ee16fcbdf6b6b351447d80d673ee0e2d87d51e02c7f59ec349be36/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/dde24e4dde3f2f621e06c899ca517c77a29031ccd1a03838f7c0721bfaebb0af/contract';
import endContract from '../../snapshots/dde24e4dde3f2f621e06c899ca517c77a29031ccd1a03838f7c0721bfaebb0af/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'knowledge_gaps',
        column: col('knowledge_base_id', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'knowledge_gaps',
        index: 'knowledge_gaps_knowledge_base_id_status_idx_014ae231',
        columns: ['knowledge_base_id', 'status'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

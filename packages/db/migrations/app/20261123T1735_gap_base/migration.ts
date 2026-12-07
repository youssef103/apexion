#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/836dedc646bc54378401faeeb729516bdd3bef52e6928050357155e43ebc5982/contract';
import startContract from '../../snapshots/836dedc646bc54378401faeeb729516bdd3bef52e6928050357155e43ebc5982/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/c5a221455328cafba5eec1f5608e618e25194b82bf5ce985a008eb5d5749f2c8/contract';
import endContract from '../../snapshots/c5a221455328cafba5eec1f5608e618e25194b82bf5ce985a008eb5d5749f2c8/contract.json' with { type: 'json' };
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

#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/97e5b07bfd4bd327c88b4608a7e35dcb532340435a217a86127aec10a354e7f8/contract';
import startContract from '../../snapshots/97e5b07bfd4bd327c88b4608a7e35dcb532340435a217a86127aec10a354e7f8/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/65b71922cdffc5595bbc722d5d0c3c5d6aa8121260275f74a72b5581a4c02c11/contract';
import endContract from '../../snapshots/65b71922cdffc5595bbc722d5d0c3c5d6aa8121260275f74a72b5581a4c02c11/contract.json' with { type: 'json' };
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

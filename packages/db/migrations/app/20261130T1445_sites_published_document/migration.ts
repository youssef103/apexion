#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/77ec34f96d3fc6e138193687bd2d23b85bab5564ef4648b3a19faad8acec3a61/contract';
import endContract from '../../snapshots/77ec34f96d3fc6e138193687bd2d23b85bab5564ef4648b3a19faad8acec3a61/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/fe8305a965fdaf9717ce5087c998ac6b09421f8db4eb1499c40819d555ea6515/contract';
import startContract from '../../snapshots/fe8305a965fdaf9717ce5087c998ac6b09421f8db4eb1499c40819d555ea6515/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'site_objects',
        column: col('published_document', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

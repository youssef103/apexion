#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/b57944ad1289d5ab483d674a4ff18a51cd0a14cf5413efac33ee399da06d6638/contract';
import endContract from '../../snapshots/b57944ad1289d5ab483d674a4ff18a51cd0a14cf5413efac33ee399da06d6638/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/cec5de61ba1c4913fe25e56ea4538a3223ab8dc6db2d05e68eaca1891a73e369/contract';
import startContract from '../../snapshots/cec5de61ba1c4913fe25e56ea4538a3223ab8dc6db2d05e68eaca1891a73e369/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'workflows',
        column: col('deleted_at', 'timestamptz', {
          codecRef: { codecId: 'pg/timestamptz-temporal@1' },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'workflows',
        column: col('needs_review', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'workflows',
        index: 'workflows_workspace_id_deleted_at_needs_review_idx_b8a944f2',
        columns: ['workspace_id', 'deleted_at', 'needs_review'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

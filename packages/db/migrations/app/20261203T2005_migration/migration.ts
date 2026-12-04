#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/76ce89f398beb3367521688ba0d87e2d9e75ca77506628d2480ace76895070d8/contract';
import endContract from '../../snapshots/76ce89f398beb3367521688ba0d87e2d9e75ca77506628d2480ace76895070d8/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/c80eb0a72dffc8fad0cc0b5ed04f8bf689f002324d2526f34edb0105d8e59be5/contract';
import startContract from '../../snapshots/c80eb0a72dffc8fad0cc0b5ed04f8bf689f002324d2526f34edb0105d8e59be5/contract.json' with { type: 'json' };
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

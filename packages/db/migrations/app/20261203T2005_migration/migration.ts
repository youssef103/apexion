#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/9b21bd092a4c11792e810033c3707a8eaee30f673c4e2c685893b5dc5eed20e8/contract';
import endContract from '../../snapshots/9b21bd092a4c11792e810033c3707a8eaee30f673c4e2c685893b5dc5eed20e8/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/23644489881f8adb97a43b9e79488ddef3241183ead070196d606e71e7d75a41/contract';
import startContract from '../../snapshots/23644489881f8adb97a43b9e79488ddef3241183ead070196d606e71e7d75a41/contract.json' with { type: 'json' };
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

#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/c5099f4ed7d18c1c781567520bddc45a37fa20a30affa6aed27c67114388ab06/contract';
import startContract from '../../snapshots/c5099f4ed7d18c1c781567520bddc45a37fa20a30affa6aed27c67114388ab06/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/92939aeab31b9a0df113299ab69fe3655bbb6b9d69e734874a5128a3427c0cc3/contract';
import endContract from '../../snapshots/92939aeab31b9a0df113299ab69fe3655bbb6b9d69e734874a5128a3427c0cc3/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropConstraint({
        schema: 'public',
        table: 'site_snapshots',
        constraint: 'site_snapshots_workspace_id_path_key',
      }),
      this.createIndex({
        schema: 'public',
        table: 'site_snapshots',
        index: 'site_snapshots_workspace_id_path_idx_807a486d',
        columns: ['workspace_id', 'path'],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

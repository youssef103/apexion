#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/d7f07710e764b898b9a6674e7035e36f85a8b5402746407b857801698b725345/contract';
import endContract from '../../snapshots/d7f07710e764b898b9a6674e7035e36f85a8b5402746407b857801698b725345/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/6cd61573044e2c6e4bea0212a5cb16bccdb2025cbd1312d7cba6a371929a49f7/contract';
import startContract from '../../snapshots/6cd61573044e2c6e4bea0212a5cb16bccdb2025cbd1312d7cba6a371929a49f7/contract.json' with { type: 'json' };
import { Migration, MigrationCLI } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropIndex({
        schema: 'public',
        table: 'sources',
        index: 'sources_one_file_per_name_53efca60',
      }),
      this.createIndex({
        schema: 'public',
        table: 'sources',
        index: 'sources_one_file_per_name_ce21df02',
        columns: ['workspace_id', 'knowledge_base_id', 'name'],
        extras: { where: "(kind = 'file')", unique: true },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

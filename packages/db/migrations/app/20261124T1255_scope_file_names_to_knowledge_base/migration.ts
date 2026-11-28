#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/8532e54e9dd8cb39001e9a16fe03a4640f051c7e88479de7fa16125d394d8b7e/contract';
import endContract from '../../snapshots/8532e54e9dd8cb39001e9a16fe03a4640f051c7e88479de7fa16125d394d8b7e/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/ed26828c85b71b57d0b8239e53e125f28c4f8bae32890a59d8218c397f414d8c/contract';
import startContract from '../../snapshots/ed26828c85b71b57d0b8239e53e125f28c4f8bae32890a59d8218c397f414d8c/contract.json' with { type: 'json' };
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

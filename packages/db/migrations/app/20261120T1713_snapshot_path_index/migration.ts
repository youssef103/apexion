#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/88bcf4cd3b6e62abc04976c9bf032400192bb1c2d4cb3c96be5c4f9836856137/contract';
import startContract from '../../snapshots/88bcf4cd3b6e62abc04976c9bf032400192bb1c2d4cb3c96be5c4f9836856137/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/cfae2a646b6077d1c80a4fc427c18ec32aa8802a155099347cc582e03d7744be/contract';
import endContract from '../../snapshots/cfae2a646b6077d1c80a4fc427c18ec32aa8802a155099347cc582e03d7744be/contract.json' with { type: 'json' };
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

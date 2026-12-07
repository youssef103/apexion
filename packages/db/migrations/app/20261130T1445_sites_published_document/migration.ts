#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/2b61a85755721f97f1acaeddff25271068e06fec8397c94ec2552f33a490ff0a/contract';
import endContract from '../../snapshots/2b61a85755721f97f1acaeddff25271068e06fec8397c94ec2552f33a490ff0a/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/ad54a74b48748f094a14a6c47a9500a6552fd64fe62b4a634190df6cfb5a739f/contract';
import startContract from '../../snapshots/ad54a74b48748f094a14a6c47a9500a6552fd64fe62b4a634190df6cfb5a739f/contract.json' with { type: 'json' };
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

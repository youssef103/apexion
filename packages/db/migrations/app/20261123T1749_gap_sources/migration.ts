#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/dde24e4dde3f2f621e06c899ca517c77a29031ccd1a03838f7c0721bfaebb0af/contract';
import startContract from '../../snapshots/dde24e4dde3f2f621e06c899ca517c77a29031ccd1a03838f7c0721bfaebb0af/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/ed26828c85b71b57d0b8239e53e125f28c4f8bae32890a59d8218c397f414d8c/contract';
import endContract from '../../snapshots/ed26828c85b71b57d0b8239e53e125f28c4f8bae32890a59d8218c397f414d8c/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, lit } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'knowledge_gaps',
        column: col('source_ids', 'uuid[]', {
          notNull: true,
          default: lit([]),
          codecRef: { codecId: 'pg/uuid@1', many: true },
        }),
      }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'knowledge_gaps',
        constraint: 'knowledge_gaps_source_ids_elem_not_null_d911fb98',
        expression: 'array_position("source_ids", NULL) IS NULL',
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

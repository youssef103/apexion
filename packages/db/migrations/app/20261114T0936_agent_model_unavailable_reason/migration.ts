#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/27d6b74944aecf5cbed97831079e5bd781c95cbf32c3ed6b1763f96ac44af3f1/contract';
import endContract from '../../snapshots/27d6b74944aecf5cbed97831079e5bd781c95cbf32c3ed6b1763f96ac44af3f1/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/c94bf9c901ce4aaf566db95a8cf7220b3a189518af637ad9ce59d79cfcf711c7/contract';
import startContract from '../../snapshots/c94bf9c901ce4aaf566db95a8cf7220b3a189518af637ad9ce59d79cfcf711c7/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'agent_models',
        column: col('unavailable_reason', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);

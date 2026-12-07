#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/afd1f6631aab523ca4e0cff46994809a4f1ad8b9501c0b68c3a5c391f6204b5f/contract';
import endContract from '../../snapshots/afd1f6631aab523ca4e0cff46994809a4f1ad8b9501c0b68c3a5c391f6204b5f/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/2fed40600255048bf2ed96d308594f82dee763d4852fe5dcd268eccb06279dbb/contract';
import startContract from '../../snapshots/2fed40600255048bf2ed96d308594f82dee763d4852fe5dcd268eccb06279dbb/contract.json' with { type: 'json' };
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

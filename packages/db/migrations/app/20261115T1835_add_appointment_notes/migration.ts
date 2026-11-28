#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/270f4b4b18c30b848b059be7257d51d4fa43a13b751a935439c47495eca3c7db/contract';
import endContract from '../../snapshots/270f4b4b18c30b848b059be7257d51d4fa43a13b751a935439c47495eca3c7db/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/53006185a18571fda1b8f0bb03e53f14695cdb93b683224a026ec4e4132a9938/contract';
import startContract from '../../snapshots/53006185a18571fda1b8f0bb03e53f14695cdb93b683224a026ec4e4132a9938/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.addColumn({
        schema: 'public',
        table: 'appointments',
        column: col('notes', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
